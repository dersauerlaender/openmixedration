// Service Worker: macht die App offline nutzbar.
// Wichtig: Unter github.io teilen sich alle Apps eines Kontos denselben Ursprung.
// Deshalb tragen alle Caches das Präfix "omr-", und beim Aufräumen werden nur eigene Caches gelöscht.
//
// Ein neuer Service Worker übernimmt nicht sofort (kein skipWaiting), sondern erst, wenn die App
// geschlossen und neu geöffnet wurde, oder über „Aktualisieren“ in den Einstellungen, das nur ohne laufende
// Fütterung geht. So greift ein Update nie mitten in einer Fütterung.
//
// Version, Dateiliste und Prüfwerte müssen mit version.json übereinstimmen (prüft tests/release.test.js).
//
// Update nur mit geänderten Dateien: Jede Datei hat einen Prüfwert (SHA-256). Beim Installieren kommt eine Datei mit
// gleichem Prüfwert aus dem bisherigen Cache, nur geänderte werden geladen (mehrere gleichzeitig). Geladene Dateien
// werden nachgeprüft; liefert der Server noch eine alte Fassung (GitHub Pages braucht nach dem Veröffentlichen ein
// paar Minuten), schlägt das Update fehl und die bisherige Version bleibt.

const VERSION = 'omr-shell-0.196.0';

// Posteingang für Dateien aus dem Teilen-Menü (Android: WhatsApp → Teilen → OpenMixedRation)
const INBOX = 'omr-share-inbox';

/** Prüfwert je Datei (von tools/bump.py) */
const HASHES = {
  './': '43701994bc33b599',
  'index.html': '43701994bc33b599',
  'manifest.webmanifest': '052f7e4704c7a98d',
  'icons/icon.svg': 'f6c6908446c38ac1',
  'icons/icon-192.png': '148cd94bf6d68998',
  'icons/icon-512.png': '0d3b8a8558f528b4',
  'src/app/style.css': '7bdf146ea5928f45',
  'src/app/main.js': '00bb0cb81926888d',
  'src/app/format.js': '708eec2f90cfa6f2',
  'src/app/demo-data.js': 'fd908c092f6979d0',
  'src/app/ids.js': 'e58f75f4605b3b81',
  'src/app/store.js': '885e016488a6ecb7',
  'src/app/wakelock.js': 'f5b97166a8137fb3',
  'src/app/home.js': '0aa06a6366b7a248',
  'src/app/masterdata-view.js': 'a02dcb5e244736d0',
  'src/app/ration-view.js': 'cff435c476a81388',
  'src/core/index.js': '769d9fefd9265080',
  'src/core/units.js': 'ebd845e947c3d5a6',
  'src/core/ration.js': '0a28b8a464c9106a',
  'src/core/sequence.js': '03f9bd7724997d71',
  'src/core/loading.js': 'f8ac389d329c6387',
  'src/core/events.js': '6819e5e6956a639b',
  'src/core/backup.js': 'e60e6eacb43ed6d2',
  'src/core/masterdata.js': '31f111cee95baf9e',
  'src/core/rationedit.js': 'd2d2388a546705bf',
  'src/app/version.js': 'fa1448f22c1058ac',
  'src/app/shell.js': 'b3550c8925c8b912',
  'src/core/stock.js': 'c96023fb6880611b',
  'src/app/stock-view.js': '5fb4e260f7b3f008',
  'src/core/reports.js': 'a75ef9d1a92f0600',
  'src/app/report-view.js': 'a6a713ffe31d3540',
  'src/app/settings.js': '28de27466138fb72',
  'src/core/manual.js': 'ab9198f52ffcfcab',
  'src/app/manual-view.js': '4d4c6dfc2f83ef5e',
  'src/core/sync.js': 'af686815f8f4ab31',
  'src/app/sync-view.js': '8df36aeb76bf07fd',
  'src/core/ranges.js': '2e421cb589f1ec51',
  'src/core/dm.js': '48cde5bf82c8051d',
  'src/app/dm-view.js': '2b9662598bd0ce90',
  'src/core/journal.js': '78eb94f6274bf4ab',
  'src/app/journal-view.js': 'dfb756e254f32dfd',
  'src/core/unloading.js': '3c58681d2a7544ae',
  'src/app/unload-view.js': '496148d7ee3affbe',
  'src/app/bar.js': '8fe80a315b8508cd',
  'src/core/wagon.js': 'a9b6a49d83a8ee12',
  'src/app/wagon-view.js': 'c97b8818704bd25d',
  'src/core/bales.js': '94dcf22c732ec9e0',
  'src/app/bale-view.js': '03de4f48fee6bf6f',
  'src/core/foldersync.js': '489df83e892ba7b2',
  'src/app/folder-sync.js': 'dddfb2b772e884b3',
  'src/core/supplements.js': '133d2e0ed546dda7',
  'src/app/supplement-view.js': '4481e2d7c3c4e33c',
  'src/core/compensation.js': '0e5759753d80df4e',
  'src/core/setup.js': 'f4780eac471a7ba8',
  'src/app/dialog.js': 'afc9e646f6bfa31b',
  'src/app/runtime.js': '97dc3fbc6920c26a',
  'src/app/masterdata-actions.js': '4fdc9d4a74d053ff',
  'src/app/stock-actions.js': '9419fa0b5d37cdc1',
  'src/app/dm-actions.js': '801483f26359f41b',
  'src/app/manual-actions.js': '7a9e8bda904919eb',
  'src/app/category-actions.js': '7476eb2aa359f46b',
  'src/app/start-setup.js': '9c4c38f9f790b96e',
  'src/app/ration-actions.js': 'ed501765207d3750',
  'src/app/folder-actions.js': '100b4b222e0fe5fb',
  'src/app/sync-actions.js': 'd99d6cd938e8b0b2',
  'src/app/feeding-actions.js': '5ba15904adeb2034',
  'src/app/bale-actions.js': '5cb1957d07486b21',
  'src/app/wagon-actions.js': '58891b1e361072dd',
  'src/app/journal-actions.js': 'e0d18d8becf9db14',
  'src/core/trough.js': '417e871f4c98ab37',
  'src/app/trough-view.js': '889d2119d180fa91',
  'src/core/silo.js': '07497e203262df67',
  'src/app/silo-view.js': 'f3954b9a955921d4',
  'src/core/weather.js': 'ba8de704fcf8c787',
  'src/app/weather-actions.js': 'd1ec5ae909faac36',
  'src/app/weather-view.js': '1f53710b969bc615',
  'src/core/overview.js': '175c133ea20b4c44',
  'src/app/home-view.js': '5bc9efc256f47124',
  'src/core/analysis.js': '939a682fcc571b50',
  'src/app/analysis-view.js': 'b384e2df8d5146db',
  'src/app/analysis-actions.js': '16ac91126e155fdf',
  'src/core/balerations.js': '266ba5c352ed13ac',
  'src/app/changelog.js': 'aa74a073d00fa42d',
  'src/app/changelog-view.js': '6598248b4ddf494a',
  'src/app/range-view.js': '96e8a2e1f1b63472',
  'src/core/thresholds.js': 'b825473806c7036c',
  'src/app/thresholds-view.js': '0405d65527b1a4ea',
  'src/core/mixdm.js': 'ca63c050eb58e6a6',
  'src/app/hold-text.js': '2fdac9caf9faa7e8',
  'src/core/refusalcontrol.js': 'ce5a29ad523f7ee7',
  'src/core/costs.js': '90a845e462ff6a4e',
  'src/core/eating.js': 'e326c5c8841d87ff',
  'src/core/consumption.js': 'ab109dddb692c85a',
  'src/core/milk.js': '1e72361f8183c49d',
  'src/app/milk-actions.js': '313dc9a64897ed66',
  'src/app/milk-view.js': '3387ef4db6e99b06',
  'src/app/form.js': '3f02f7ba4b93cd05',
  'src/app/usage-log.js': 'b303c6bd372863f3',
  'src/app/alarm.js': '84c51f0beeae2629',
  'src/core/robotimport.js': '919b80dd471a3d64',
  'src/app/feed-menu-view.js': '134ef5f941e6ebfb',
  'src/app/tiles.js': 'a6f336f50ac52780',
  'src/app/ration-wizard.js': '6111e5d1ccfa2a98',
  'src/core/transition.js': '2291d8f759f64d2b',
  'src/app/transition-view.js': 'c5cb42ee87e776d1',
  'src/app/batch-wizard.js': '92c9c9056fd06e3f',
  'src/app/wizard-actions.js': '2fcb43d04ab148db',
  'src/app/silo-wizard.js': '29fa4451171e318a',
  'src/app/weather-fetch.js': 'e08a19b5c8448095',
  'src/core/pasture.js': '1aa04c1e01fddf5e',
  'src/core/rationmix.js': 'fee7afa32b3631f3',
  'src/app/pasture-view.js': '0de2321cd6fb8926',
  'src/core/et0.js': '66cb6b04fd1e16bf',
  'src/core/relay.js': 'a1765e12c31503b9',
  'src/core/relaycode.js': '301fd425fc0d5029',
  'src/app/relay-client.js': 'ccbdc952a80cfde3',
  'src/app/relay-actions.js': '841964fd819c86e6',
  'src/app/relay-view.js': 'f18b9b6de3258175',
  'src/core/qr.js': '8d3c694bae921d65',
  'src/app/qr-scan.js': '7db839f49feae485',
  'src/app/wide.js': 'c357da29edc8b570',
  'src/app/wide.css': '980f57de2f2e88ea',
  'src/app/ration-overview.js': '3e37edc342443402',
  'src/core/rationoverview.js': 'df0b0a85a9f9414c',
  'src/core/weatherdays.js': '167fab250c2097a9',
  'src/app/feeding-start.js': 'f91b44e538aa56e5',
  'src/app/loading-screen.js': 'cced233d345d9fbc',
  'src/app/loading-actions.js': '47826264de5e4ce0',
  'src/core/clockchange.js': '2910e26144013d2f',
  'src/app/clock-view.js': 'd6300169b0f31678',
  'src/app/clock-actions.js': '9562e65c8d91d66a',
  'src/core/feedtable.js': 'f87a68ceccf3ab0a',
  'src/app/zip.js': 'f0ebdfa0217e6d10',
  'src/app/nutrient-actions.js': 'e65e7e6446eee727',
  'src/app/nutrient-view.js': '3d39e58be6704ca6',
  'src/core/nutrients.js': 'efa186c46cb5a02c',
  'src/core/feedmix.js': '54ad1c42ab9aa9ab',
  'src/core/rationnutrients.js': '548e4e4d6c9d75bf',
  'src/app/ration-nutrition.js': 'fa17d4f48decab80',
  'src/core/feedcategories.js': '90540f6255f0d91a',
  'src/core/intakemilk.js': '15e2e97a2f18ea2f',
  'src/app/intake-milk-view.js': 'cf0971fe79b56847',
  'src/core/milkcontents.js': '0645e15357664b4a',
  'src/core/labreport.js': '32fc5d201998acc7',
  'src/core/filekind.js': 'b656762a1e155eee',
  'src/app/pdf.js': '834b980602f5907c',
  'src/app/shared-actions.js': '9e113f89c3f88f77',
  'src/app/shared-view.js': '6b3a40de53b6a4b3',
  'src/core/feedlimits.js': '7d45b95c69bbe3e0',
  'src/core/amountlimits.js': '8c72f2927e3eda39',
  'src/app/limits-view.js': 'c39a033cf18bf264',
  'src/app/limits-actions.js': 'fecdabe8bf8426ba',
  'src/core/dryguide.js': 'f20dc53ca7257f78',
  'src/core/rationcompare.js': '3d659e66e86daae7',
  'src/app/ration-compare.js': '6ad5ddbc4abb9d3f',
  'src/app/plan-actions.js': 'e829f7d24645efef',
  'src/app/plan-view.js': 'c2d25b7ece623b0d',
  'src/app/ration-assess.js': '4ec1ba178dc0de63',
  'src/core/linprog.js': '114548c3d65ca735',
  'src/core/rationplan.js': '24f72f9041699920',
  'src/core/silagerisk.js': '3f4e9f2b86161fe5',
  'src/app/silage-risk-view.js': '0e58cd9dc4ab99d5',
  'src/core/rationrange.js': '1018e8d00e081bf8',
  'src/app/stock-goals-view.js': 'a2920b033484ed0a',
  'src/app/stock-goals-actions.js': '79523446868da770',
  'src/app/ration-tabs.js': '086b77fb2a514f19',
  'src/core/feedtemplates.js': '3b48c569d37f2c98',
  'src/core/farmsetup.js': 'b7e3ee3378336750',
  'src/app/farm-setup-view.js': 'eba76e8848471637',
  'src/app/farm-setup-actions.js': 'f7399f9dd9af1a8a',
  'src/core/mixplan.js': 'eece29bbcc5e84f7',
  'src/core/mixrules.js': 'a72980d6435388ed',
  'src/app/mix-view.js': '38831561e08176fe',
  'src/app/mix-actions.js': 'eb443608d8e56d57',
  'src/app/step-drag.js': '08208d026bb00748',
  'src/core/newfeeds.js': '177df15d435fd17a',
  'src/app/newfeed-view.js': 'dea1fc85be792009',
  'src/app/newfeed-actions.js': 'e1526d0b032637c0',
  'src/app/food-limits-view.js': '0ee151ed33ea98d9',
  'src/app/food-limits-actions.js': '2d053ec258ca0b39',
  'src/core/nutrientguide.js': '62b790278c6448f5',
  'src/app/nutrient-guide-view.js': 'c14b16e654a62754',
  'src/app/nutrient-guide-actions.js': 'e6ee01096393dcd8',
  'src/app/settings-view.js': 'd8caa85e8a1847b1',
  'src/app/settings-search.js': 'ae1950aac8a52a9c',
  'src/app/pdf-write.js': 'fbfea668db305591',
  'src/app/ration-pdf.js': '9becde67adc383ce',
  'src/app/ration-pdf-actions.js': '462b06c532388c46',
  'src/app/disclaimer.js': 'cb7cae6caaacd2c9',
  'src/app/use-notice.js': '52c9201df7627fca',
  'src/core/appointment.js': 'e7217a980f919bce',
  'src/app/calendar-view.js': '9e6752a4800327e6',
  'src/app/calendar-actions.js': 'e82b90e176a70395',
  'src/core/intakerisk.js': '7f6e4a953ed837da',
  'src/app/intake-risk-view.js': 'a5a291abef9d284d',
  'src/core/healthindex.js': '3df9b1aa7dba1f6b',
  'src/app/health-view.js': '635631a4cef8e29a',
  'src/app/fonts/atkinson-next.woff2': '0a86f2809c02d36f',
  'src/app/fonts/atkinson-next-symbols.woff2': '2a64a0534b517002',
  'src/app/fonts/OFL.txt': 'aca6a428580965d2',
  'src/app/i18n.js': '4bb2c18c10a96812',
  'src/app/lang/en.json': '32cee869cd1f9cd2',
  'src/app/lang/pl.json': 'de9f307e844db19d',
  'src/app/lang/ro.json': 'a079bb9a545280bf',
  'src/app/translation-view.js': 'be4be0c888099cbe',
  'src/app/translation-actions.js': 'f6edf3774e85eff6',
  'src/app/health-info.js': 'cd512bfa689f4edb',
};

const SHELL = [
  './',
  'index.html',
  'manifest.webmanifest',
  'icons/icon.svg',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'src/app/style.css',
  'src/app/main.js',
  'src/app/format.js',
  'src/app/demo-data.js',
  'src/app/ids.js',
  'src/app/store.js',
  'src/app/wakelock.js',
  'src/app/home.js',
  'src/app/masterdata-view.js',
  'src/app/ration-view.js',
  'src/core/index.js',
  'src/core/units.js',
  'src/core/ration.js',
  'src/core/sequence.js',
  'src/core/loading.js',
  'src/core/events.js',
  'src/core/backup.js',
  'src/core/masterdata.js',
  'src/core/rationedit.js',
  'src/app/version.js',
  'src/app/shell.js',
  'src/core/stock.js',
  'src/app/stock-view.js',
  'src/core/reports.js',
  'src/app/report-view.js',
  'src/app/settings.js',
  'src/core/manual.js',
  'src/app/manual-view.js',
  'src/core/sync.js',
  'src/app/sync-view.js',
  'src/core/ranges.js',
  'src/core/dm.js',
  'src/app/dm-view.js',
  'src/core/journal.js',
  'src/app/journal-view.js',
  'src/core/unloading.js',
  'src/app/unload-view.js',
  'src/app/bar.js',
  'src/core/wagon.js',
  'src/app/wagon-view.js',
  'src/core/bales.js',
  'src/app/bale-view.js',
  'src/core/foldersync.js',
  'src/app/folder-sync.js',
  'src/core/supplements.js',
  'src/app/supplement-view.js',
  'src/core/compensation.js',
  'src/core/setup.js',
  'src/app/dialog.js',
  'src/app/runtime.js',
  'src/app/masterdata-actions.js',
  'src/app/stock-actions.js',
  'src/app/dm-actions.js',
  'src/app/manual-actions.js',
  'src/app/category-actions.js',
  'src/app/start-setup.js',
  'src/app/ration-actions.js',
  'src/app/folder-actions.js',
  'src/app/sync-actions.js',
  'src/app/feeding-actions.js',
  'src/app/bale-actions.js',
  'src/app/wagon-actions.js',
  'src/app/journal-actions.js',
  'src/core/trough.js',
  'src/app/trough-view.js',
  'src/core/silo.js',
  'src/app/silo-view.js',
  'src/core/weather.js',
  'src/app/weather-actions.js',
  'src/app/weather-view.js',
  'src/core/overview.js',
  'src/app/home-view.js',
  'src/core/analysis.js',
  'src/app/analysis-view.js',
  'src/app/analysis-actions.js',
  'src/core/balerations.js',
  'src/app/changelog.js',
  'src/app/changelog-view.js',
  'src/app/range-view.js',
  'src/core/thresholds.js',
  'src/app/thresholds-view.js',
  'src/core/mixdm.js',
  'src/app/hold-text.js',
  'src/core/refusalcontrol.js',
  'src/core/costs.js',
  'src/core/eating.js',
  'src/core/consumption.js',
  'src/core/milk.js',
  'src/app/milk-actions.js',
  'src/app/milk-view.js',
  'src/app/form.js',
  'src/app/usage-log.js',
  'src/app/alarm.js',
  'src/core/robotimport.js',
  'src/app/feed-menu-view.js',
  'src/app/tiles.js',
  'src/app/ration-wizard.js',
  'src/core/transition.js',
  'src/app/transition-view.js',
  'src/app/batch-wizard.js',
  'src/app/wizard-actions.js',
  'src/app/silo-wizard.js',
  'src/app/weather-fetch.js',
  'src/core/pasture.js',
  'src/core/rationmix.js',
  'src/app/pasture-view.js',
  'src/core/et0.js',
  'src/core/relay.js',
  'src/core/relaycode.js',
  'src/app/relay-client.js',
  'src/app/relay-actions.js',
  'src/app/relay-view.js',
  'src/core/qr.js',
  'src/app/qr-scan.js',
  'src/app/wide.js',
  'src/app/wide.css',
  'src/app/ration-overview.js',
  'src/core/rationoverview.js',
  'src/core/weatherdays.js',
  'src/app/feeding-start.js',
  'src/app/loading-screen.js',
  'src/app/loading-actions.js',
  'src/core/clockchange.js',
  'src/app/clock-view.js',
  'src/app/clock-actions.js',
  'src/core/feedtable.js',
  'src/app/zip.js',
  'src/app/nutrient-actions.js',
  'src/app/nutrient-view.js',
  'src/core/nutrients.js',
  'src/core/feedmix.js',
  'src/core/rationnutrients.js',
  'src/app/ration-nutrition.js',
  'src/core/feedcategories.js',
  'src/core/intakemilk.js',
  'src/app/intake-milk-view.js',
  'src/core/milkcontents.js',
  'src/core/labreport.js',
  'src/core/filekind.js',
  'src/app/pdf.js',
  'src/app/shared-actions.js',
  'src/app/shared-view.js',
  'src/core/feedlimits.js',
  'src/core/amountlimits.js',
  'src/app/limits-view.js',
  'src/app/limits-actions.js',
  'src/core/dryguide.js',
  'src/core/rationcompare.js',
  'src/app/ration-compare.js',
  'src/app/plan-actions.js',
  'src/app/plan-view.js',
  'src/app/ration-assess.js',
  'src/core/linprog.js',
  'src/core/rationplan.js',
  'src/core/silagerisk.js',
  'src/app/silage-risk-view.js',
  'src/core/rationrange.js',
  'src/app/stock-goals-view.js',
  'src/app/stock-goals-actions.js',
  'src/app/ration-tabs.js',
  'src/core/feedtemplates.js',
  'src/core/farmsetup.js',
  'src/app/farm-setup-view.js',
  'src/app/farm-setup-actions.js',
  'src/core/mixplan.js',
  'src/core/mixrules.js',
  'src/app/mix-view.js',
  'src/app/mix-actions.js',
  'src/app/step-drag.js',
  'src/core/newfeeds.js',
  'src/app/newfeed-view.js',
  'src/app/newfeed-actions.js',
  'src/app/food-limits-view.js',
  'src/app/food-limits-actions.js',
  'src/core/nutrientguide.js',
  'src/app/nutrient-guide-view.js',
  'src/app/nutrient-guide-actions.js',
  'src/app/settings-view.js',
  'src/app/settings-search.js',
  'src/app/pdf-write.js',
  'src/app/ration-pdf.js',
  'src/app/ration-pdf-actions.js',
  'src/app/disclaimer.js',
  'src/app/use-notice.js',
  'src/core/appointment.js',
  'src/app/calendar-view.js',
  'src/app/calendar-actions.js',
  'src/core/intakerisk.js',
  'src/app/intake-risk-view.js',
  'src/core/healthindex.js',
  'src/app/health-view.js',
  'src/app/fonts/atkinson-next.woff2',
  'src/app/fonts/atkinson-next-symbols.woff2',
  'src/app/fonts/OFL.txt',
  'src/app/i18n.js',
  'src/app/lang/en.json',
  'src/app/lang/pl.json',
  'src/app/lang/ro.json',
  'src/app/translation-view.js',
  'src/app/translation-actions.js',
  'src/app/health-info.js',
];

const HASHES_KEY = 'omr-hashes.json';

/** SHA-256 der Antwort, erste 16 Zeichen @param {Response} res */
async function digest(res) {
  const buf = await crypto.subtle.digest('SHA-256', await res.clone().arrayBuffer());
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('').slice(0, 16);
}

/** Fortschritt an die geöffnete App melden */
async function report(msg) {
  for (const c of await self.clients.matchAll({ includeUncontrolled: true, type: 'window' })) c.postMessage({ type: 'omr-update-progress', ...msg });
}

/** Eine Datei frisch laden und prüfen; bei alter Fassung einmal mit Prüfwert in der Adresse (umgeht CDN-Caches) */
async function fetchChecked(url) {
  const want = HASHES[url];
  for (const u of [url, `${url}${url.includes('?') ? '&' : '?'}h=${want}`]) {
    const res = await fetch(new Request(u, { cache: 'reload' }));
    if (res.ok && (!want || (await digest(res)) === want)) return res;
  }
  throw new Error(`Datei noch nicht in der neuen Fassung verfügbar: ${url}`);
}

self.addEventListener('install', (event) => {
  // Schnellerer Start: Der Browser holt die Dateien unter src/ direkt aus dem Cache dieser Version, ohne für jede
  // den Service Worker zu fragen. Kann er das nicht (Safari, Firefox), bleibt es beim Weg über „fetch“ unten.
  if (typeof event.addRoutes === 'function' && typeof URLPattern === 'function') {
    try {
      const pathname = `${new URL('./src/', self.location).pathname}*`;
      event.waitUntil(Promise.resolve(event.addRoutes({ condition: { requestMethod: 'get', urlPattern: new URLPattern({ pathname }) }, source: { cacheName: VERSION } })).catch(() => {}));
    } catch { /* dann ohne */ }
  }
  event.waitUntil((async () => {
    const cache = await caches.open(VERSION);
    // Bisherige Caches mit ihren Prüfwerten: unveränderte Dateien von dort übernehmen
    const old = [];
    for (const k of await caches.keys()) {
      if (!k.startsWith('omr-shell-') || k === VERSION) continue;
      const c = await caches.open(k);
      const h = await c.match(HASHES_KEY);
      old.push({ cache: c, hashes: h ? await h.json() : {} });
    }
    const todo = [...SHELL];
    let done = 0, fetched = 0;
    const total = todo.length;
    const worker = async () => {
      while (todo.length) {
        const url = todo.shift();
        const prev = old.find((o) => o.hashes[url] && o.hashes[url] === HASHES[url]);
        const hit = prev ? await prev.cache.match(url) : undefined;
        if (hit) await cache.put(url, hit);
        else { await cache.put(url, await fetchChecked(url)); fetched++; }
        done++;
        report({ done, total, fetched });
      }
    };
    await Promise.all(Array.from({ length: 6 }, worker));
    await cache.put(HASHES_KEY, new Response(JSON.stringify(HASHES), { headers: { 'Content-Type': 'application/json' } }));
    report({ done: total, total, fetched, installed: true });
  })().catch(async (err) => {
    // Halb gefüllten Cache wegwerfen; die bisherige Version bleibt aktiv
    await caches.delete(VERSION);
    report({ error: String(err?.message ?? err) });
    throw err;
  }));
});

// Wechsel auf die neue Version nur auf Wunsch der App (dort nur ohne laufende Fütterung)
self.addEventListener('message', (event) => {
  if (event.data?.type === 'omr-skip-waiting') self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k.startsWith('omr-') && k !== VERSION && k !== INBOX).map((k) => caches.delete(k))),
    ),
  );
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  const url = new URL(request.url);
  const scope = new URL('./', self.location).pathname;
  // Geteilte Dateien entgegennehmen, im Posteingang ablegen und die App öffnen; die App liest sie dann ein
  if (request.method === 'POST' && url.pathname === `${scope}share-target`) {
    event.respondWith((async () => {
      const form = await request.formData();
      const inbox = await caches.open(INBOX);
      let i = 0;
      for (const f of form.getAll('files')) {
        if (!(f instanceof File)) continue;
        await inbox.put(new Request(`${scope}share-inbox/${Date.now()}-${i++}`), new Response(f, {
          headers: { 'X-Filename': encodeURIComponent(f.name), 'Content-Type': f.type || 'application/octet-stream' },
        }));
      }
      // Geteilter Text, z. B. aus Google Lens: wie eine Textdatei behandeln
      const text = form.get('text');
      if (typeof text === 'string' && text.trim() && !i) {
        await inbox.put(new Request(`${scope}share-inbox/${Date.now()}-text`), new Response(text, { headers: { 'X-Filename': encodeURIComponent('Geteilter Text'), 'Content-Type': 'text/plain;charset=utf-8' } }));
      }
      return Response.redirect(`${scope}?share=1`, 303);
    })());
    return;
  }
  if (request.method !== 'GET') return;
  // Nur Dateien dieser App bedienen, nichts von anderen Apps unter derselben Adresse.
  if (url.origin !== self.location.origin || !url.pathname.startsWith(new URL('./', self.location).pathname)) return;
  // Server zum Herunterladen: immer die aktuelle Fassung, nicht zwischenspeichern
  if (url.pathname.startsWith(`${scope}server/`)) return;
  // Die Versionsdatei für die Updatesuche immer frisch vom Server
  if (url.pathname.endsWith('/version.json')) {
    event.respondWith(fetch(request, { cache: 'no-store' }));
    return;
  }

  event.respondWith(
    caches.match(request, { ignoreSearch: true }).then((cached) => {
      if (cached) return cached;
      return fetch(request).then((response) => {
        if (response.ok) {
          const copy = response.clone();
          caches.open(VERSION).then((cache) => cache.put(request, copy));
        }
        return response;
      });
    }),
  );
});
