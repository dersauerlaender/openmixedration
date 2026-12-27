// Gemeinsame Typen des Rechenkerns (JSDoc). Diese Datei enthält keinen ausführbaren Code.

/**
 * @typedef {Object} Feed Futtermittel
 * @property {string} id
 * @property {string} name
 * @property {string} [categoryId]
 * @property {number} dmFraction TS-Gehalt als Anteil 0–1
 * @property {boolean} [stockTracked] Lagerführung (Standard: ja)
 * @property {'grass'|'protein'|'energy'|'maize'|'straw'|'mineral'|'other'} [feedType] Futterart, folgt der Hauptkategorie (feedcategories.js)
 * @property {string} [lastUntil] Vorratsziel: Bestand soll bis zum Beginn dieses Tages reichen (YYYY-MM-DD)
 * @property {import('./appointment.js').EmptyAppointment} [emptyAppointment] in den Kalender gelegter Termin „Futter leer“
 * @property {boolean} [homeGrown] selbst erzeugt: zählt nicht in „IOFC Zukauf“ (ohne Angabe Zukauf)
 * @property {import('./feedtable.js').FeedNutrients} [nutrients] Nährstoffe je kg TM
 * @property {{input:'bales'|'amount', perDayFmKg?:number}} [consumption] Verbrauch ohne Futteraufnahme: Bestand folgt
 *   eingegebenen Ständen (Ballen oder Menge); gewogene Fütterungen zählen zur Futteraufnahme und buchen ab (vom offenen
 *   Ballen bzw. Stand, vor dem ersten Stand normal); perDayFmKg = Startschätzung
 */

/**
 * @typedef {Object} FeedCategory Futtermittelkategorie: feste Hauptkategorie oder eigene darunter
 * @property {string} id
 * @property {string} name
 * @property {string} [parentId]
 */

/**
 * @typedef {Object} Storage Silo / Lagerort
 * @property {string} id
 * @property {string} name
 * @property {string} [kind] z. B. 'bunker' (Fahrsilo), 'heap' (freier Haufen), 'bag' (Siloschlauch), 'bales' (Ballenlager), 'tower' (Hochsilo), 'hall', 'tank', 'other'
 * @property {number} [capacityFmKg]
 * @property {number} [chamberWidthM] Kammerbreite (Vorschlag für die Maße des Silostocks)
 * @property {number} [wallHeightM] Wandhöhe (Vorschlag für die Maße bei „Kammer überfüllt“)
 * @property {import('./silo.js').SiloGeometry} [geometry] alte Maße am Lagerort (vor silo.dimensioned), gelten bis
 *   zu den ersten Maßen als Ereignis
 * @property {boolean} [weatherExposed] wetteroffen
 * @property {boolean} [mixed] Mischlager: Futtermittel werden gemeinsam im Verhältnis der eingelagerten Mengen
 *   entnommen (z. B. Gras mit Mais obendrauf); kann dann als Position in einer Ration stehen
 */

/**
 * @typedef {Object} FeedGroup Futtergruppe
 * @property {string} id
 * @property {string} name
 * @property {number} animalCount
 * @property {'mix'|'onDemand'} [feedingMode] Mischration (Standard) oder Ballen nach Bedarf
 * @property {string[]} [unloadOrder] Standard-Entladereihenfolge, wenn Gruppen mitgefüttert werden
 * @property {boolean} [lactating] laktierende Gruppe: hat Milch und einen IOFC
 * @property {import('./dryguide.js').DryPhase} [dryPhase] Trockensteher und welche Zeit vor der Kalbung; nicht zusammen mit `lactating`
 * @property {number} [bodyMassKg] Gewicht je Tier, für den Nährstoffbedarf
 * @property {number} [milkFatPercent] Fettgehalt der Milch in %
 * @property {number} [milkProteinPercent] Eiweißgehalt der Milch in %
 * @property {import('./amountlimits.js').FeedLimits} [feedLimits] eigene Mindest- und Höchstmengen je Futtermittel
 */

/**
 * Mengenangabe, wie sie eingegeben wurde. Intern wird daraus kg TM pro Tier.
 * - basis: 'dm' = kg TM, 'fm' = kg FM
 * - per: 'animal' = pro Tier und Tag, 'group' = für die Gruppe (über referenceAnimalCount),
 *        'mix1000' = je 1000 kg FM der übrigen Mischung (nur bei Futtermittel-Positionen)
 * @typedef {Object} AmountSpec
 * @property {number} value
 * @property {'dm'|'fm'} basis
 * @property {'animal'|'group'|'mix1000'} per
 * @property {number} [referenceAnimalCount] Pflicht bei per = 'group'
 */

/**
 * @typedef {Object} FeedRationItem Position mit festem Futtermittel
 * @property {'feed'} kind
 * @property {string} id
 * @property {string} feedId
 * @property {AmountSpec} amount
 */

/**
 * @typedef {Object} CategoryFeedLimit Aktives Futtermittel einer Kategorie-Position
 * @property {string} feedId
 * @property {AmountSpec} [min]
 * @property {AmountSpec} [max]
 */

/**
 * @typedef {Object} CategoryRationItem Kategorie-Position: TM-Ziel, aktive Futtermittel, freies Verhältnis
 * @property {'category'} kind
 * @property {string} id
 * @property {string} categoryId
 * @property {AmountSpec} target Ziel; per 'mix1000' ist hier nicht erlaubt
 * @property {CategoryFeedLimit[]} feeds
 * @property {number} [referenceDmFraction] TS-Gehalt zur Umrechnung eines FM-Ziels;
 *   ohne Angabe der Mittelwert der aktiven Futtermittel
 */

/**
 * @typedef {Object} RationBlockItem Ration als Baustein (noch nicht berechnet, nur Typ)
 * @property {'ration'} kind
 * @property {string} id
 * @property {string} rationId
 * @property {number} share Anteil 0–1
 */

/** @typedef {FeedRationItem|CategoryRationItem|RationBlockItem} RationItem */

/**
 * Mengenvorgabe eines Ladeschritts, absolut für eine Fütterung in kg FM.
 * - fixed ohne fmKg: die ganze Position
 * - range: Bereich in kg FM
 * - remainder: Rest der Position nach den vorherigen Schritten derselben Position
 * @typedef {{type:'fixed', fmKg?:number} | {type:'range', minFmKg:number, maxFmKg:number} | {type:'remainder'}} StepQuantity
 */

/**
 * @typedef {Object} LoadLoadStep
 * @property {'load'} kind
 * @property {string} id
 * @property {string} itemId Rationsposition, zu der der Schritt gehört
 * @property {StepQuantity} quantity
 */

/**
 * @typedef {Object} InstructionLoadStep
 * @property {'instruction'} kind
 * @property {string} id
 * @property {string} text
 */

/**
 * @typedef {Object} TimerLoadStep
 * @property {'timer'} kind
 * @property {string} id
 * @property {string} label
 * @property {number} [targetSeconds]
 * @property {number} [minSeconds]
 * @property {number} [maxSeconds]
 */

/** @typedef {LoadLoadStep|InstructionLoadStep|TimerLoadStep} LoadStep */

/**
 * @typedef {Object} LoadingSequence Beladereihenfolge
 * @property {boolean} free Ausdrücklich freie Reihenfolge (nur innerhalb von Kategorie-Positionen)
 * @property {boolean} timing Zeitmessung je Schritt
 * @property {LoadStep[]} steps
 */

/**
 * @typedef {Object} Ration
 * @property {string} id
 * @property {string} groupId
 * @property {string} name
 * @property {string} validFrom ISO-Datum
 * @property {string} [validTo] ISO-Datum
 * @property {number} refusalAllowance Restfutter-Zuschlag als Anteil, z. B. 0.06; mit adjustAllowance das Ziel der Restfutter-Regelung
 * @property {boolean} [adjustAllowance] Zuschlag beim Start nach den Resten anpassen (Restfutter-Regelung)
 * @property {number} [defaultIntervalHours] Standardabstand bis zur nächsten Fütterung in Stunden (Standard 24)
 * @property {string[]} [feedingTimes] übliche Fütterungszeiten, z. B. ['06:00'] (für spätere Vorschläge)
 * @property {number} [transitionDays] Übergang über N Tage: anteilig aus der vorherigen und dieser Ration (Standard 0 = sofort)
 * @property {import('./pasture.js').PastureEffect} [pastureEffect] wie die Weide die Mischration ändert (ohne Angabe gar nicht)
 * @property {RationItem[]} items
 * @property {LoadingSequence} sequence
 */

export {};
