package com.barnbox.billing;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.ClipData;
import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.CancellationSignal;
import android.os.Environment;
import android.os.ParcelFileDescriptor;
import android.print.PageRange;
import android.print.PrintAttributes;
import android.print.PrintDocumentAdapter;
import android.print.PrintDocumentInfo;
import android.print.PrintManager;
import android.provider.MediaStore;
import android.util.Base64;
import androidx.core.content.FileProvider;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.util.Arrays;

/**
 * Local Android bridge for receipt PDF download (MediaStore / scoped Downloads),
 * direct PDF sharing to WhatsApp or system chooser (FileProvider), and native
 * Android printing (PrintManager) without requiring storage permissions.
 */
@CapacitorPlugin(name = "ReceiptNative")
public class ReceiptNativePlugin extends Plugin {
  private static final int MAX_PDF_BYTES = 10 * 1024 * 1024; // 10 MB safety cap
  private static final int MAX_FILENAME_LEN = 80;
  private static final long TEMP_TTL_MS = 24L * 60L * 60L * 1000L; // 24 hours
  private static final String TEMP_DIR_NAME = "receipts";
  private static final byte[] PDF_MAGIC = "%PDF-".getBytes(StandardCharsets.US_ASCII);
  private static final String[] WHATSAPP_PACKAGES = {"com.whatsapp", "com.whatsapp.w4b"};

  @PluginMethod
  public void savePdf(PluginCall call) {
    final byte[] pdf;
    final String filename;
    try {
      pdf = decodePdf(call);
      filename = sanitizeFilename(call.getString("filename"));
    } catch (IllegalArgumentException e) {
      call.reject(e.getMessage());
      return;
    }

    try {
      String location;
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
        location = saveWithMediaStore(getContext(), pdf, filename);
      } else {
        location = saveToAppDownloads(getContext(), pdf, filename);
      }
      JSObject result = new JSObject();
      result.put("ok", true);
      result.put("filename", filename);
      result.put("location", location);
      call.resolve(result);
    } catch (IOException | RuntimeException e) {
      call.reject("Could not save PDF on this device.");
    }
  }

  @PluginMethod
  public void sharePdf(PluginCall call) {
    final byte[] pdf;
    final String filename;
    final String text = call.getString("text", "");
    final boolean preferWhatsApp = call.getBoolean("preferWhatsApp", true);
    try {
      pdf = decodePdf(call);
      filename = sanitizeFilename(call.getString("filename"));
    } catch (IllegalArgumentException e) {
      call.reject(e.getMessage());
      return;
    }

    Activity activity = getActivity();
    if (activity == null) {
      call.reject("App window is unavailable.");
      return;
    }

    try {
      File file = writeCachePdf(getContext(), pdf, filename);
      Uri uri = FileProvider.getUriForFile(
        getContext(),
        getContext().getPackageName() + ".fileprovider",
        file
      );

      Intent send = new Intent(Intent.ACTION_SEND);
      send.setType("application/pdf");
      send.putExtra(Intent.EXTRA_STREAM, uri);
      if (text != null && !text.isEmpty()) {
        send.putExtra(Intent.EXTRA_TEXT, text);
      }
      send.setClipData(ClipData.newRawUri("Receipt PDF", uri));
      send.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);

      activity.runOnUiThread(() -> {
        try {
          if (preferWhatsApp) {
            String waPkg = findInstalledWhatsApp(getContext());
            if (waPkg != null) {
              Intent direct = new Intent(send);
              direct.setPackage(waPkg);
              try {
                activity.startActivity(direct);
                JSObject result = new JSObject();
                result.put("ok", true);
                result.put("target", waPkg);
                call.resolve(result);
                return;
              } catch (ActivityNotFoundException ignored) {
                // Fall through to system share chooser.
              }
            }
          }

          Intent chooser = Intent.createChooser(send, "Share receipt PDF");
          chooser.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
          activity.startActivity(chooser);
          JSObject result = new JSObject();
          result.put("ok", true);
          result.put("target", "chooser");
          call.resolve(result);
        } catch (ActivityNotFoundException e) {
          call.reject("No app available to share this PDF.");
        }
      });
    } catch (IOException | IllegalArgumentException e) {
      call.reject("Could not prepare PDF for sharing.");
    }
  }

  @PluginMethod
  public void printPdf(PluginCall call) {
    final byte[] pdf;
    final String filename;
    final String rawJob = call.getString("jobName", "BAR N BOX Receipt");
    try {
      pdf = decodePdf(call);
      filename = sanitizeFilename(call.getString("jobName", "receipt.pdf"));
    } catch (IllegalArgumentException e) {
      call.reject(e.getMessage());
      return;
    }

    final String jobName =
      rawJob != null && !rawJob.trim().isEmpty()
        ? rawJob.trim().substring(0, Math.min(rawJob.trim().length(), MAX_FILENAME_LEN))
        : "BAR N BOX Receipt";

    Activity activity = getActivity();
    if (activity == null) {
      call.reject("App window is unavailable.");
      return;
    }

    try {
      File file = writeCachePdf(getContext(), pdf, filename);
      activity.runOnUiThread(() -> {
        PrintManager printManager =
          (PrintManager) activity.getSystemService(Context.PRINT_SERVICE);
        if (printManager == null) {
          call.reject("Printing is not available on this device.");
          return;
        }
        PrintDocumentAdapter adapter = new FilePdfPrintAdapter(file, filename);
        printManager.print(jobName, adapter, new PrintAttributes.Builder().build());
        JSObject result = new JSObject();
        result.put("ok", true);
        call.resolve(result);
      });
    } catch (IOException | RuntimeException e) {
      call.reject("Could not open print preview.");
    }
  }

  private static byte[] decodePdf(PluginCall call) {
    String base64 = call.getString("base64");
    if (base64 == null || base64.isEmpty()) {
      throw new IllegalArgumentException("PDF data is required.");
    }
    int comma = base64.indexOf(',');
    if (comma >= 0 && base64.substring(0, comma).contains("base64")) {
      base64 = base64.substring(comma + 1);
    }
    int maxEncodedLen = ((MAX_PDF_BYTES + 2) / 3) * 4 + 16;
    if (base64.length() > maxEncodedLen) {
      throw new IllegalArgumentException("PDF exceeds the 10 MB size limit.");
    }
    final byte[] decoded;
    try {
      decoded = Base64.decode(base64, Base64.DEFAULT);
    } catch (IllegalArgumentException e) {
      throw new IllegalArgumentException("PDF data is invalid.");
    }
    if (decoded.length == 0 || decoded.length > MAX_PDF_BYTES) {
      throw new IllegalArgumentException("PDF exceeds the 10 MB size limit.");
    }
    if (
      decoded.length < PDF_MAGIC.length ||
      !Arrays.equals(Arrays.copyOfRange(decoded, 0, PDF_MAGIC.length), PDF_MAGIC)
    ) {
      throw new IllegalArgumentException("Invalid PDF file.");
    }
    return decoded;
  }

  private static String sanitizeFilename(String raw) {
    if (raw == null || raw.trim().isEmpty()) {
      return "receipt.pdf";
    }
    String base = raw.trim().replace('/', '-').replace('\\', '-');
    String cleaned = base.replaceAll("[^A-Za-z0-9._-]", "-").replaceAll("^\\.+", "");
    if (cleaned.isEmpty()) {
      cleaned = "receipt.pdf";
    }
    if (!cleaned.toLowerCase(java.util.Locale.ROOT).endsWith(".pdf")) {
      cleaned = cleaned + ".pdf";
    }
    if (cleaned.length() > MAX_FILENAME_LEN) {
      int keep = MAX_FILENAME_LEN - 4;
      cleaned = cleaned.substring(0, keep) + ".pdf";
    }
    return cleaned;
  }

  private static File writeCachePdf(Context context, byte[] pdf, String filename)
    throws IOException {
    File dir = new File(context.getCacheDir(), TEMP_DIR_NAME);
    if (!dir.exists() && !dir.mkdirs()) {
      throw new IOException("Unable to create cache directory");
    }
    cleanupOldTempFiles(dir);
    File out = new File(dir, filename);
    if (!out.getCanonicalPath().startsWith(dir.getCanonicalPath() + File.separator)) {
      throw new IOException("Invalid output path");
    }
    try (FileOutputStream fos = new FileOutputStream(out, false)) {
      fos.write(pdf);
      fos.flush();
    }
    return out;
  }

  private static void cleanupOldTempFiles(File dir) {
    File[] children = dir.listFiles();
    if (children == null) return;
    long cutoff = System.currentTimeMillis() - TEMP_TTL_MS;
    for (File child : children) {
      if (child.isFile() && child.lastModified() < cutoff) {
        // Best-effort cleanup of stale shared/printed receipt PDFs.
        child.delete();
      }
    }
  }

  private static String saveWithMediaStore(Context context, byte[] pdf, String filename)
    throws IOException {
    ContentResolver resolver = context.getContentResolver();
    ContentValues values = new ContentValues();
    values.put(MediaStore.MediaColumns.DISPLAY_NAME, filename);
    values.put(MediaStore.MediaColumns.MIME_TYPE, "application/pdf");
    values.put(
      MediaStore.MediaColumns.RELATIVE_PATH,
      Environment.DIRECTORY_DOWNLOADS + "/BAR-N-BOX"
    );
    values.put(MediaStore.MediaColumns.IS_PENDING, 1);

    Uri uri = resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values);
    if (uri == null) {
      throw new IOException("Unable to create download entry");
    }
    try {
      try (OutputStream out = resolver.openOutputStream(uri)) {
        if (out == null) {
          throw new IOException("Unable to open download stream");
        }
        out.write(pdf);
        out.flush();
      }
      ContentValues done = new ContentValues();
      done.put(MediaStore.MediaColumns.IS_PENDING, 0);
      resolver.update(uri, done, null, null);
      return "Downloads/BAR-N-BOX/" + filename;
    } catch (IOException | RuntimeException e) {
      resolver.delete(uri, null, null);
      throw e;
    }
  }

  private static String saveToAppDownloads(Context context, byte[] pdf, String filename)
    throws IOException {
    File dir = context.getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS);
    if (dir == null) {
      dir = new File(context.getCacheDir(), TEMP_DIR_NAME);
    }
    if (!dir.exists() && !dir.mkdirs()) {
      throw new IOException("Unable to create downloads directory");
    }
    File out = new File(dir, filename);
    if (!out.getCanonicalPath().startsWith(dir.getCanonicalPath() + File.separator)) {
      throw new IOException("Invalid output path");
    }
    try (FileOutputStream fos = new FileOutputStream(out, false)) {
      fos.write(pdf);
      fos.flush();
    }
    return out.getAbsolutePath();
  }

  private static String findInstalledWhatsApp(Context context) {
    PackageManager pm = context.getPackageManager();
    for (String pkg : WHATSAPP_PACKAGES) {
      try {
        pm.getPackageInfo(pkg, 0);
        return pkg;
      } catch (PackageManager.NameNotFoundException ignored) {
        // Try next package.
      }
    }
    return null;
  }

  private static final class FilePdfPrintAdapter extends PrintDocumentAdapter {
    private final File file;
    private final String documentName;

    FilePdfPrintAdapter(File file, String documentName) {
      this.file = file;
      this.documentName = documentName;
    }

    @Override
    public void onLayout(
      PrintAttributes oldAttributes,
      PrintAttributes newAttributes,
      CancellationSignal cancellationSignal,
      LayoutResultCallback callback,
      Bundle extras
    ) {
      if (cancellationSignal.isCanceled()) {
        callback.onLayoutCancelled();
        return;
      }
      PrintDocumentInfo info = new PrintDocumentInfo.Builder(documentName)
        .setContentType(PrintDocumentInfo.CONTENT_TYPE_DOCUMENT)
        .setPageCount(PrintDocumentInfo.PAGE_COUNT_UNKNOWN)
        .build();
      callback.onLayoutFinished(info, true);
    }

    @Override
    public void onWrite(
      PageRange[] pages,
      ParcelFileDescriptor destination,
      CancellationSignal cancellationSignal,
      WriteResultCallback callback
    ) {
      try (
        InputStream in = new FileInputStream(file);
        OutputStream out = new FileOutputStream(destination.getFileDescriptor())
      ) {
        byte[] buffer = new byte[16 * 1024];
        int read;
        while ((read = in.read(buffer)) >= 0) {
          if (cancellationSignal.isCanceled()) {
            callback.onWriteCancelled();
            return;
          }
          out.write(buffer, 0, read);
        }
        out.flush();
        callback.onWriteFinished(new PageRange[] {PageRange.ALL_PAGES});
      } catch (IOException e) {
        callback.onWriteFailed("Could not write receipt PDF to printer.");
      }
    }
  }
}
