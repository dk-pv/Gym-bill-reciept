package com.barnbox.billing;

import android.os.Bundle;
import android.webkit.CookieManager;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
  @Override
  public void onCreate(Bundle savedInstanceState) {
    registerPlugin(ReceiptNativePlugin.class);
    super.onCreate(savedInstanceState);
    CookieManager cookieManager = CookieManager.getInstance();
    cookieManager.setAcceptCookie(true);
    if (getBridge() != null && getBridge().getWebView() != null) {
      cookieManager.setAcceptThirdPartyCookies(getBridge().getWebView(), true);
    }
  }
}
