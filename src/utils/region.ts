/**
 * Time zones outside `Europe/` that still belong to regulated territory: EEA/UK/Swiss islands
 * (Canaries, Madeira, Azores, Iceland, Faroe, Svalbard) and every Brazilian zone (LGPD).
 */
const EXTRA_ZONES = new Set([
  'America/Sao_Paulo',
  'America/Bahia',
  'America/Fortaleza',
  'America/Recife',
  'America/Belem',
  'America/Maceio',
  'America/Araguaina',
  'America/Santarem',
  'America/Manaus',
  'America/Cuiaba',
  'America/Campo_Grande',
  'America/Porto_Velho',
  'America/Boa_Vista',
  'America/Rio_Branco',
  'America/Eirunepe',
  'America/Noronha',
  'Atlantic/Canary',
  'Atlantic/Madeira',
  'Atlantic/Azores',
  'Atlantic/Reykjavik',
  'Atlantic/Faroe',
  'Arctic/Longyearbyen',
]);

/**
 * Whether to show the consent banner. A time zone is only an approximation of where the
 * visitor is, so it errs towards asking: an unknown zone shows the banner. The real regional
 * default is enforced by Google from the IP (see CONSENT_REGIONS), so a miss here never
 * turns cookies on for a visitor in those regions.
 */
export const needsConsentPrompt = (timeZone: string | undefined = currentTimeZone()): boolean => {
  if (!timeZone) return true;
  return timeZone.startsWith('Europe/') || EXTRA_ZONES.has(timeZone);
};

function currentTimeZone(): string | undefined {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || undefined;
  } catch {
    return undefined;
  }
}
