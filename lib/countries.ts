export interface Country {
  /** ISO 3166-1 alpha-2 code (e.g. "IN", "AE", "US"). */
  iso: string;
  /** Display country name. */
  name: string;
  /** International dialing code with leading "+" (e.g. "+91"). */
  dialCode: string;
  /** Native Unicode regional-indicator flag emoji (e.g. "🇮🇳"). */
  flag: string;
  /** Optional extra search terms (e.g. "UAE", "UK", "USA"). */
  aliases?: string[];
}

type RawCountry = [iso: string, name: string, dialCode: string, aliases?: string[]];

const isoToFlag = (iso: string) =>
  String.fromCodePoint(
    ...[...iso.toUpperCase()].map((ch) => 0x1f1e6 + ch.charCodeAt(0) - 65),
  );

// Complete ISO 3166-1 country & territory calling codes.
// India (+91) is listed first as the BAR N BOX default; remaining entries are alphabetical.
const RAW_COUNTRIES: RawCountry[] = [
  ['IN', 'India', '+91', ['IND', 'Bharat']],
  ['AF', 'Afghanistan', '+93'],
  ['AL', 'Albania', '+355'],
  ['DZ', 'Algeria', '+213'],
  ['AS', 'American Samoa', '+1684'],
  ['AD', 'Andorra', '+376'],
  ['AO', 'Angola', '+244'],
  ['AI', 'Anguilla', '+1264'],
  ['AG', 'Antigua and Barbuda', '+1268'],
  ['AR', 'Argentina', '+54'],
  ['AM', 'Armenia', '+374'],
  ['AW', 'Aruba', '+297'],
  ['AU', 'Australia', '+61', ['AUS']],
  ['AT', 'Austria', '+43'],
  ['AZ', 'Azerbaijan', '+994'],
  ['BS', 'Bahamas', '+1242'],
  ['BH', 'Bahrain', '+973'],
  ['BD', 'Bangladesh', '+880'],
  ['BB', 'Barbados', '+1246'],
  ['BY', 'Belarus', '+375'],
  ['BE', 'Belgium', '+32'],
  ['BZ', 'Belize', '+501'],
  ['BJ', 'Benin', '+229'],
  ['BM', 'Bermuda', '+1441'],
  ['BT', 'Bhutan', '+975'],
  ['BO', 'Bolivia', '+591'],
  ['BA', 'Bosnia and Herzegovina', '+387'],
  ['BW', 'Botswana', '+267'],
  ['BR', 'Brazil', '+55'],
  ['IO', 'British Indian Ocean Territory', '+246'],
  ['VG', 'British Virgin Islands', '+1284'],
  ['BN', 'Brunei', '+673'],
  ['BG', 'Bulgaria', '+359'],
  ['BF', 'Burkina Faso', '+226'],
  ['BI', 'Burundi', '+257'],
  ['KH', 'Cambodia', '+855'],
  ['CM', 'Cameroon', '+237'],
  ['CA', 'Canada', '+1', ['CAN']],
  ['CV', 'Cape Verde', '+238'],
  ['KY', 'Cayman Islands', '+1345'],
  ['CF', 'Central African Republic', '+236'],
  ['TD', 'Chad', '+235'],
  ['CL', 'Chile', '+56'],
  ['CN', 'China', '+86', ['PRC']],
  ['CO', 'Colombia', '+57'],
  ['KM', 'Comoros', '+269'],
  ['CG', 'Congo', '+242'],
  ['CD', 'Congo (DRC)', '+243'],
  ['CK', 'Cook Islands', '+682'],
  ['CR', 'Costa Rica', '+506'],
  ['CI', 'Côte d’Ivoire', '+225', ['Ivory Coast']],
  ['HR', 'Croatia', '+385'],
  ['CU', 'Cuba', '+53'],
  ['CW', 'Curaçao', '+599'],
  ['CY', 'Cyprus', '+357'],
  ['CZ', 'Czech Republic', '+420', ['Czechia']],
  ['DK', 'Denmark', '+45'],
  ['DJ', 'Djibouti', '+253'],
  ['DM', 'Dominica', '+1767'],
  ['DO', 'Dominican Republic', '+1809'],
  ['EC', 'Ecuador', '+593'],
  ['EG', 'Egypt', '+20'],
  ['SV', 'El Salvador', '+503'],
  ['GQ', 'Equatorial Guinea', '+240'],
  ['ER', 'Eritrea', '+291'],
  ['EE', 'Estonia', '+372'],
  ['SZ', 'Eswatini', '+268', ['Swaziland']],
  ['ET', 'Ethiopia', '+251'],
  ['FK', 'Falkland Islands', '+500'],
  ['FO', 'Faroe Islands', '+298'],
  ['FJ', 'Fiji', '+679'],
  ['FI', 'Finland', '+358'],
  ['FR', 'France', '+33'],
  ['GF', 'French Guiana', '+594'],
  ['PF', 'French Polynesia', '+689'],
  ['GA', 'Gabon', '+241'],
  ['GM', 'Gambia', '+220'],
  ['GE', 'Georgia', '+995'],
  ['DE', 'Germany', '+49', ['DEU']],
  ['GH', 'Ghana', '+233'],
  ['GI', 'Gibraltar', '+350'],
  ['GR', 'Greece', '+30'],
  ['GL', 'Greenland', '+299'],
  ['GD', 'Grenada', '+1473'],
  ['GP', 'Guadeloupe', '+590'],
  ['GU', 'Guam', '+1671'],
  ['GT', 'Guatemala', '+502'],
  ['GN', 'Guinea', '+224'],
  ['GW', 'Guinea-Bissau', '+245'],
  ['GY', 'Guyana', '+592'],
  ['HT', 'Haiti', '+509'],
  ['HN', 'Honduras', '+504'],
  ['HK', 'Hong Kong', '+852'],
  ['HU', 'Hungary', '+36'],
  ['IS', 'Iceland', '+354'],
  ['ID', 'Indonesia', '+62'],
  ['IR', 'Iran', '+98'],
  ['IQ', 'Iraq', '+964'],
  ['IE', 'Ireland', '+353'],
  ['IL', 'Israel', '+972'],
  ['IT', 'Italy', '+39'],
  ['JM', 'Jamaica', '+1876'],
  ['JP', 'Japan', '+81'],
  ['JO', 'Jordan', '+962'],
  ['KZ', 'Kazakhstan', '+7'],
  ['KE', 'Kenya', '+254'],
  ['KI', 'Kiribati', '+686'],
  ['XK', 'Kosovo', '+383'],
  ['KW', 'Kuwait', '+965'],
  ['KG', 'Kyrgyzstan', '+996'],
  ['LA', 'Laos', '+856'],
  ['LV', 'Latvia', '+371'],
  ['LB', 'Lebanon', '+961'],
  ['LS', 'Lesotho', '+266'],
  ['LR', 'Liberia', '+231'],
  ['LY', 'Libya', '+218'],
  ['LI', 'Liechtenstein', '+423'],
  ['LT', 'Lithuania', '+370'],
  ['LU', 'Luxembourg', '+352'],
  ['MO', 'Macau', '+853'],
  ['MG', 'Madagascar', '+261'],
  ['MW', 'Malawi', '+265'],
  ['MY', 'Malaysia', '+60'],
  ['MV', 'Maldives', '+960'],
  ['ML', 'Mali', '+223'],
  ['MT', 'Malta', '+356'],
  ['MH', 'Marshall Islands', '+692'],
  ['MQ', 'Martinique', '+596'],
  ['MR', 'Mauritania', '+222'],
  ['MU', 'Mauritius', '+230'],
  ['YT', 'Mayotte', '+262'],
  ['MX', 'Mexico', '+52'],
  ['FM', 'Micronesia', '+691'],
  ['MD', 'Moldova', '+373'],
  ['MC', 'Monaco', '+377'],
  ['MN', 'Mongolia', '+976'],
  ['ME', 'Montenegro', '+382'],
  ['MS', 'Montserrat', '+1664'],
  ['MA', 'Morocco', '+212'],
  ['MZ', 'Mozambique', '+258'],
  ['MM', 'Myanmar', '+95', ['Burma']],
  ['NA', 'Namibia', '+264'],
  ['NR', 'Nauru', '+674'],
  ['NP', 'Nepal', '+977'],
  ['NL', 'Netherlands', '+31', ['Holland']],
  ['NC', 'New Caledonia', '+687'],
  ['NZ', 'New Zealand', '+64'],
  ['NI', 'Nicaragua', '+505'],
  ['NE', 'Niger', '+227'],
  ['NG', 'Nigeria', '+234'],
  ['NU', 'Niue', '+683'],
  ['NF', 'Norfolk Island', '+672'],
  ['KP', 'North Korea', '+850'],
  ['MK', 'North Macedonia', '+389'],
  ['MP', 'Northern Mariana Islands', '+1670'],
  ['NO', 'Norway', '+47'],
  ['OM', 'Oman', '+968'],
  ['PK', 'Pakistan', '+92'],
  ['PW', 'Palau', '+680'],
  ['PS', 'Palestine', '+970'],
  ['PA', 'Panama', '+507'],
  ['PG', 'Papua New Guinea', '+675'],
  ['PY', 'Paraguay', '+595'],
  ['PE', 'Peru', '+51'],
  ['PH', 'Philippines', '+63'],
  ['PL', 'Poland', '+48'],
  ['PT', 'Portugal', '+351'],
  ['PR', 'Puerto Rico', '+1787'],
  ['QA', 'Qatar', '+974'],
  ['RE', 'Réunion', '+262'],
  ['RO', 'Romania', '+40'],
  ['RU', 'Russia', '+7'],
  ['RW', 'Rwanda', '+250'],
  ['KN', 'Saint Kitts and Nevis', '+1869'],
  ['LC', 'Saint Lucia', '+1758'],
  ['VC', 'Saint Vincent and the Grenadines', '+1784'],
  ['WS', 'Samoa', '+685'],
  ['SM', 'San Marino', '+378'],
  ['ST', 'São Tomé and Príncipe', '+239'],
  ['SA', 'Saudi Arabia', '+966', ['KSA']],
  ['SN', 'Senegal', '+221'],
  ['RS', 'Serbia', '+381'],
  ['SC', 'Seychelles', '+248'],
  ['SL', 'Sierra Leone', '+232'],
  ['SG', 'Singapore', '+65', ['SGP']],
  ['SX', 'Sint Maarten', '+1721'],
  ['SK', 'Slovakia', '+421'],
  ['SI', 'Slovenia', '+386'],
  ['SB', 'Solomon Islands', '+677'],
  ['SO', 'Somalia', '+252'],
  ['ZA', 'South Africa', '+27'],
  ['KR', 'South Korea', '+82'],
  ['SS', 'South Sudan', '+211'],
  ['ES', 'Spain', '+34'],
  ['LK', 'Sri Lanka', '+94'],
  ['SD', 'Sudan', '+249'],
  ['SR', 'Suriname', '+597'],
  ['SE', 'Sweden', '+46'],
  ['CH', 'Switzerland', '+41'],
  ['SY', 'Syria', '+963'],
  ['TW', 'Taiwan', '+886'],
  ['TJ', 'Tajikistan', '+992'],
  ['TZ', 'Tanzania', '+255'],
  ['TH', 'Thailand', '+66'],
  ['TL', 'Timor-Leste', '+670'],
  ['TG', 'Togo', '+228'],
  ['TO', 'Tonga', '+676'],
  ['TT', 'Trinidad and Tobago', '+1868'],
  ['TN', 'Tunisia', '+216'],
  ['TR', 'Turkey', '+90', ['Türkiye']],
  ['TM', 'Turkmenistan', '+993'],
  ['TC', 'Turks and Caicos Islands', '+1649'],
  ['TV', 'Tuvalu', '+688'],
  ['UG', 'Uganda', '+256'],
  ['UA', 'Ukraine', '+380'],
  ['AE', 'United Arab Emirates', '+971', ['UAE', 'Dubai', 'Abu Dhabi']],
  ['GB', 'United Kingdom', '+44', ['UK', 'Britain', 'England']],
  ['US', 'United States', '+1', ['USA', 'America']],
  ['UY', 'Uruguay', '+598'],
  ['UZ', 'Uzbekistan', '+998'],
  ['VU', 'Vanuatu', '+678'],
  ['VA', 'Vatican City', '+379'],
  ['VE', 'Venezuela', '+58'],
  ['VN', 'Vietnam', '+84'],
  ['VI', 'U.S. Virgin Islands', '+1340'],
  ['YE', 'Yemen', '+967'],
  ['ZM', 'Zambia', '+260'],
  ['ZW', 'Zimbabwe', '+263'],
];

export const COUNTRIES: Country[] = RAW_COUNTRIES.map(([iso, name, dialCode, aliases]) => ({
  iso,
  name,
  dialCode,
  flag: isoToFlag(iso),
  ...(aliases ? { aliases } : {}),
}));

export const DEFAULT_COUNTRY: Country = COUNTRIES[0]; // India (+91)

const COUNTRY_BY_ISO = new Map<string, Country>(COUNTRIES.map((c) => [c.iso, c]));

// Preferred primary country when multiple territories share the same calling code.
const PRIMARY_COUNTRY_BY_DIAL: Record<string, string> = {
  '+1': 'US',
  '+7': 'RU',
  '+44': 'GB',
  '+61': 'AU',
  '+91': 'IN',
  '+212': 'MA',
  '+262': 'RE',
  '+599': 'CW',
  '+971': 'AE',
};

const COUNTRIES_BY_DIAL_DESC = [...COUNTRIES].sort((a, b) => {
  if (b.dialCode.length !== a.dialCode.length) {
    return b.dialCode.length - a.dialCode.length;
  }
  const aPrimary = PRIMARY_COUNTRY_BY_DIAL[a.dialCode] === a.iso ? 0 : 1;
  const bPrimary = PRIMARY_COUNTRY_BY_DIAL[b.dialCode] === b.iso ? 0 : 1;
  return aPrimary - bPrimary;
});

export function getCountryByIso(iso?: string): Country {
  if (!iso) return DEFAULT_COUNTRY;
  return COUNTRY_BY_ISO.get(iso.toUpperCase()) ?? DEFAULT_COUNTRY;
}

/** Searches countries by country name, ISO code, aliases (e.g. UAE, USA, UK), or dialing code. */
export function filterCountries(query: string): Country[] {
  const q = query.trim().toLowerCase();
  if (!q) return COUNTRIES;
  const dialQuery = q.replace(/\s+/g, '');
  const numericDial = dialQuery.replace(/^\+/, '');
  return COUNTRIES.filter((c) => {
    if (c.name.toLowerCase().includes(q)) return true;
    if (c.iso.toLowerCase().includes(q)) return true;
    if (c.dialCode.includes(dialQuery)) return true;
    if (/^\d+$/.test(numericDial) && c.dialCode.slice(1).startsWith(numericDial)) return true;
    return c.aliases?.some((a) => a.toLowerCase().includes(q)) ?? false;
  });
}

function matchCountryByDigits(digits: string): { country: Country; national: string } | null {
  for (const c of COUNTRIES_BY_DIAL_DESC) {
    const code = c.dialCode.slice(1);
    if (digits.startsWith(code) && digits.length > code.length) {
      return { country: c, national: digits.slice(code.length) };
    }
  }
  return null;
}

/**
 * Parses a stored or pasted phone number into `{ country, national }`.
 * Handles:
 * - "+91 9876543210", "+919876543210", "(+91) 96457 84580" -> IN + national
 * - "+971 501234567", "+971501234567", "00971501234567" -> AE + "501234567"
 * - "+1 4155551234" -> US + "4155551234"
 * - "9876543210" (legacy Indian record without "+") -> IN + "9876543210"
 * - Duplicate prefix "+91 +91 9876543210" -> IN + "9876543210"
 */
export function parseInternationalPhone(
  value: string | null | undefined,
  fallbackIso = DEFAULT_COUNTRY.iso,
): { country: Country; national: string } {
  const fallback = getCountryByIso(fallbackIso);
  if (!value) return { country: fallback, national: '' };
  let trimmed = value.trim();
  if (!trimmed) return { country: fallback, national: '' };

  // Strip surrounding parentheses around leading dial code, e.g. "(+91) 96457 84580".
  trimmed = trimmed.replace(/^\((\+\d{1,4})\)/, '$1');

  // Convert IDD "00" prefix to "+".
  if (trimmed.startsWith('00')) {
    trimmed = `+${trimmed.slice(2).trimStart()}`;
  }

  // Collapse accidentally pasted duplicate "+" prefixes (e.g. "+91 +91 9876543210").
  const multiPlusMatch = trimmed.match(/^\+\d{1,4}\s*(\+\d[\d\s()-]*)$/);
  if (multiPlusMatch) {
    trimmed = multiPlusMatch[1];
  }

  if (trimmed.startsWith('+')) {
    const digits = trimmed.slice(1).replace(/\D/g, '');
    if (!digits) return { country: fallback, national: '' };
    const matched = matchCountryByDigits(digits);
    if (matched) {
      let national = matched.national;
      // Avoid duplicate "+91 919876543210" when a 10-digit Indian mobile follows a redundant 91.
      if (matched.country.iso === 'IN' && /^91[6-9]\d{9}$/.test(national)) {
        national = national.slice(2);
      }
      return { country: matched.country, national };
    }
    return { country: fallback, national: digits };
  }

  const digits = trimmed.replace(/\D/g, '');
  if (!digits) return { country: fallback, national: '' };

  // Legacy Indian formats without "+": 09876543210 or 919876543210.
  if (fallback.iso === 'IN') {
    if (/^91[6-9]\d{9}$/.test(digits)) {
      return { country: fallback, national: digits.slice(2) };
    }
    if (/^0[6-9]\d{9}$/.test(digits)) {
      return { country: fallback, national: digits.slice(1) };
    }
  }

  return { country: fallback, national: digits };
}

/**
 * Formats a selected country and national digits into consistent international storage format:
 * e.g. India -> "+91 9876543210", UAE -> "+971 501234567", empty digits -> "".
 */
export function formatInternationalPhone(country: Country, nationalDigits: string): string {
  const digits = nationalDigits.replace(/\D/g, '');
  if (!digits) return '';
  const code = country.dialCode.slice(1);
  const clean =
    country.iso === 'IN' && /^91[6-9]\d{9}$/.test(digits)
      ? digits.slice(2)
      : digits.startsWith(code) &&
          digits.length - code.length >= 10 &&
          country.iso === 'IN'
        ? digits.slice(code.length)
        : digits;
  return `${country.dialCode} ${clean}`;
}

/** Formats stored phone numbers (including legacy "9876543210" or "+919876543210") for display. */
export function formatDisplayPhone(value: string | null | undefined): string {
  if (!value || !value.trim()) return '-';
  const parsed = parseInternationalPhone(value);
  return parsed.national ? formatInternationalPhone(parsed.country, parsed.national) : '-';
}

/** Compact normalized E.164 value (e.g. "+919876543210") for duplicate comparisons. */
export function compactInternationalPhone(value: string | null | undefined): string {
  const trimmed = value?.trim() ?? '';
  if (!trimmed) return '';
  const parsed = parseInternationalPhone(trimmed);
  return parsed.national ? `${parsed.country.dialCode}${parsed.national}` : '';
}

/**
 * Validates an international phone number string (optional when empty).
 * Returns an error message when invalid, or `undefined` when valid.
 */
export function validateInternationalPhone(value: string | null | undefined): string | undefined {
  const trimmed = value?.trim() ?? '';
  if (!trimmed) return undefined;
  if ((trimmed.match(/\+/g) ?? []).length > 1) {
    return 'Please enter a valid WhatsApp number.';
  }
  const { country, national } = parseInternationalPhone(trimmed);
  if (!national) return 'Please enter a valid WhatsApp number.';
  if (country.iso === 'IN') {
    return /^[6-9]\d{9}$/.test(national)
      ? undefined
      : 'Enter a valid 10-digit Indian WhatsApp number.';
  }
  const totalDigits = country.dialCode.slice(1).length + national.length;
  if (national.length < 5 || totalDigits < 7 || totalDigits > 15) {
    return 'Please enter a valid WhatsApp number.';
  }
  return undefined;
}
