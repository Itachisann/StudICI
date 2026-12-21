# Changelog

Tutte le modifiche rilevanti di StudICI. Il testo della sezione di ogni versione viene
pubblicato automaticamente come note della **GitHub Release** (vedi `.github/workflows/build-ipa.yml`).

> **Regola di rilascio:** a ogni nuova versione aggiungere qui una sezione `## 1.x.y` _prima_ del push.

## 3.1.2

### Aspetto e Sfondi Dinamici
- **Sfondi dinamici animati a tema (`ThemeContext.tsx`, `DynamicThemedBackground.tsx`, `settings.tsx`, `index.tsx`, `viaggio.tsx`, `aule.tsx`)**:
  - Aggiunta la voce `Sfondo dinamico` nella sezione `ASPETTO` di `Profilo` (persistita in `AsyncStorage` sotto `app_dynamic_bg_preset`) con 7 stili animati oltre a `Statico`: `Aurora` (veli diagonali su curve di Lissajous), `Cielo stellato` (stelle scintillanti e stelle cadenti con posizione/angolo casuali), `Buco nero` (lente gravitazionale doppia, disco di accrescimento inclinato davanti/dietro l'orizzonte degli eventi e particelle orbitanti), `Astrolabio` (costellazioni e anelli contro-rotanti), `Petali` (petali trasportati dal vento), `Prisma` (sfaccettature geometriche traslucide) e `Lucciole` (luci organiche in risalita).
  - Animazioni eseguite su UI thread con `react-native-reanimated` e `react-native-svg` senza ombre dinamiche, sincronizzate tra `Orario`, `Viaggio`, `Aule` e `Profilo` tramite un unico `SharedValue` globale (`GLOBAL_CLOCK_SEC = makeMutable(0)`) così lo sfondo resta continuo al cambio tab senza scatti; pausa automatica in background (`AppState`) e supporto a `Riduci movimento`.
- **Fix troncamento righe `ASPETTO` (`settings.tsx`)**: rimosso il `maxWidth: "48%"` annidato su `rowDetail` dentro `themeRowPreview` (spostato su `themeRowPreview` con `aspectRowDetail`) per mostrare correttamente i nomi di `Tema` e `Sfondo dinamico` senza tagli prematuri.

## 3.1.1

[Aggiornamento obbligatorio]

### Viaggio, Auto e Mappe
- **Geocoding nativo di sistema e polylines ancorate al civico esatto (`drivingRouter.ts`)**: introdotto `queryNativeSystemGeocode` (`Location.geocodeAsync` → Apple `CLGeocoder` su iOS / Google Geocoder su Android) come motore primario in `resolveOriginCoordinates` e per il raffinamento dei civici in `searchPlaces`, con bump cache `studici_driving_route_cache_v2`. Aggiunto `matchesCurrentEndpoints` in `getOrDiscoverSavedCarRoutes` (bump `@studici_mapkit_base_routes_v6`) per scartare vecchie rotte salvate se il punto di partenza della polilinea dista più di `120m` dal civico attuale.
- **Evidenziazione immediata percorsi su mappa e allineamento minuti (`CommuterConfigModal.tsx`)**: rese stabili le `<Polyline>` di sfondo con un overlay dedicato al percorso attivo (`activeRouteGeom`, `zIndex={10}`) e `fitToCoordinates` al cambio di `activeRouteId` su `MKMapView`; allineato `outMins` della card `Percorso stradale` su `drivingEstimate?.durationMinutes ?? localConfig.carLeg.durationMinutes`.
- **Separazione traffico/meteo, azzeramento margine notturno e soglia range `>= 2 min` (`drivingRouter.ts`, `commuter.ts`, `commuterOptimizer.ts`, `viaggio.tsx`)**:
  - In `computePessimisticMarginSeconds` azzerato il margine pessimistico fuori punta/notte quando `rawDelaySec < 60` e `peakFactor < 0.15`.
  - Ancorati `Solitamente X min` e il ritardo `+Y min` al tempo base delle 03:00 (`rawBaseMins`) e separato il ritardo stradale reale (`trafficDelayMinutes`, usato per `fluencyStatus`) dal ritardo meteo (`weatherDelayMinutes` + `weatherLabel`), mostrato in una riga dedicata dentro `carActiveRoadStrip` in `CarTrafficStatusBox` senza etichetta `LIVE`.
  - Il range `min–max` sulla durata auto compare solo con reale variabilità di traffico `>= 2 min` (il meteo si somma direttamente alla durata attesa).
  - Estratto il solo nome della città (`extractCityName`) nei sottotitoli delle card auto Andata/Ritorno (`Città ➔ Stazione` / `Stazione ➔ Città`).
- **Stato vuoto `Nessun collegamento trovato` e timeout ViaggiaTreno (`viaggio.tsx`, `trenitaliaApi.ts`)**: sostituito il tasto `Ricalcola` con `NativeActionButton` e `forceInlineLoading` (transizione animata verso `Calcolo tempi...` senza spinner pull-to-refresh); silenziato il warning su `FetchRequestCanceledException` in `fetchViaggiaTrenoText`.

### Orario, Note e Profilo
- **Swipe azioni nel modale note di Orari (`ContextNotesListModal.tsx`)**: sostituito `SwipeToDeleteRow` con `SwipeActionsRow` (completa, modifica, elimina con full-swipe e feedback aptico) e `cardWidth`/`cornerRadius` uniformi su `NoteItemContextMenu`.
- **Icona nota lezioni e occhio Dati Studente (`index.tsx`, `settings.tsx`)**: sostituita l'icona di aggiunta nota sulle singole card lezione con `document-text-outline` quando vuota; nascosto il pulsante occhio nell'header `DATI STUDENTE` quando matricola ed email non sono impostate.

## 3.1.0

### Viaggio, Auto e Treni
- **Intervallo durata auto `min–max` e finestra LIVE `-30/+30 min` (`drivingRouter.ts`, `commuter.ts`, `commuterOptimizer.ts`, `viaggio.tsx`)**: estesa in `resolveTargetDepartureMsForMapKit` la finestra di traffico live MapKit per oggi a `-30/+30 min` rispetto alla partenza stimata. In modalità non-live i percorsi auto espongono l'intervallo `[minDurationMinutes, maxDurationMinutes]` (mostrato su badge durata, sottotitolo e `CarTrafficStatusBox`) e adottano l'estremo superiore come durata effettiva per garantire l'arrivo entro il treno; in modalità live viene mostrato il singolo valore reale con indicatore `• LIVE`.
- **Apertura diretta su GPS al ritorno dopo la lezione (`TransitBoardCard.tsx`, `viaggio.tsx`)**: introdotta la prop `defaultOriginMode` su `TransitBoardCard` per inizializzare la scheda direttamente su `current_location` senza flash o animazioni dall'aula non appena viene superato l'orario di partenza dalla lezione al ritorno (`isPastReturnLectureDeparture`), nascondendo la tappa `leave-lecture-leg` fin dal primo render.
- **Orario stazione di origine su `TrainRouteProgress.tsx`**: uniformata l'etichetta iniziale a `Origine` e aggiunto l'orario compatto di partenza dall'origine quando la corsa parte da una stazione a monte rispetto a quella di salita dell'utente, con orario programmato barrato e orario effettivo affiancato in caso di ritardo o anticipo.
- **Timeout feed MIT RSS (`disruptionsService.ts`)**: esteso il timeout di `scioperi.mit.gov.it` a `12s` e silenziati i warning sui timeout/abort attesi con fallback sugli eventi già in cache.

### Orario e Presenze
- **Fix rimozione presenza (`attendance.ts`)**: sostituito `splice()` in-place con `.filter()` immutabile in `toggleAttendanceForDate` e aggiunte copie difensive in `getAttendanceRecords`, `getCachedAttendanceRecords` e `saveAttendanceList`, risolvendo il mancato re-render della UI alla rimozione di una presenza.
- **Presenza giornaliera e lezioni escluse (`index.tsx`)**: in `handleDayLongPress`, filtrate le lezioni tramite `!isLessonExcluded(dayIdx, cls, excludedSet)` così la pressione prolungata sul giorno ignora le lezioni escluse.

## 3.0.10

### Viaggio, Percorsi in Stazione e Parcheggio Dinamico
- **Calcolo dinamico binario ↔ fermata mezzi (`drivingRouter.ts`, `transitBoardService.ts`, `commuterOptimizer.ts`, `TransitBoardCard.tsx`, `viaggio.tsx`)**: introdotto `resolveStationPlatformCoords` basato sui dati OSM della stazione (`railway=platform` con `ref`, sottopassaggi/scale e cache 30 giorni). Sia all'andata (`walkBeforeMinutes`, dal binario di discesa alla fermata bus/metro) sia al ritorno (`walkAfterMinutes`, dalla fermata di discesa al binario di partenza) il tempo a piedi viene calcolato dinamicamente dalle coordinate reali del binario del treno fino alla fermata specifica del mezzo, eliminando i minimi statici fissi.
- **Modello dinamico di occupazione/svuotamento parcheggi di stazione (`drivingRouter.ts`, `commuterOptimizer.ts`, `viaggio.tsx`)**:
  - Estesa la cache geometrica di stazione (`@studici_station_parking_walk_v4`) per misurare sia il parcheggio più vicino (`nearestParking`) sia il fondo/parcheggio secondario entro 380m (`farthestParking`) via OSRM foot per ciascun binario.
  - Introdotto in `computeParkingOccupancyRatio` un modello deterministico *stock-and-flow* a 3 coorti pendolari (full-time, studenti/turni 7–13, arrivi tarda mattina) basato sull'orario del treno di andata: mantiene la saturazione piena nella fascia `08:15–13:00` finché non iniziano i rientri dalle `13:00` in poi.
  - Separato l'anticipo personalizzato (`parkingBufferMinutes`) dalla camminata dinamica: all'andata la tappa `Parcheggio & accesso` somma entrambi (`X min + Y min a piedi`) e salva l'ancora giornaliera persistita (`@studici_outbound_parking_anchors_v1`), così al ritorno dello stesso giorno vengono applicati gli stessi minuti a piedi dell'andata.
- **Fix troncamento titolo `Regionale Veloce` (`viaggio.tsx`)**: aggiunta larghezza piena su `stepTitleRow` e `flexWrap: "wrap"` su `stepTitleText` per evitare il taglio a metà parola sui titoli lunghi delle card treno.

## 3.0.9

[Aggiornamento obbligatorio]

### Viaggio, Treni e Mezzi Urbani
- **Fix aggiornamento al rientro in app e pull-to-refresh infinito (`viaggio.tsx`)**: aggiunto timeout massimo di sicurezza (18s su `computeCommuterItinerary` + guard timer 16s su `refreshing`) e reset garantito di `refreshing` nel `finally` anche in caso di refresh concorrenti. Passato `forceRefresh: isRefresh` anche al rientro dal background (`AppState -> 'active'`), pulendo eventuali `pendingTrainRef` rimasti sospesi e invalidando la cache live Trenitalia.
- **Fix ritardi gonfiati e corse passate premature sui bus (`romaGtfsRtService.ts`, `transitBoardService.ts`, `TransitBoardCard.tsx`)**: ristretta in `applyRomaGtfsRtOverlayToItineraries` la finestra del fallback `(routeId, fromStopId)` da `[-4, +25]` a `[-3, +12]` min evitando agganci errati su corse successive; rimossa l'aggiunta sintetica di `fluency.rideTrafficDelayMinutes` sulle corse già coperte da telemetria live GTFS-RT e limitata la stima sintetica sui mezzi senza GPS ai soli casi con avvisi o ritardi reali di corridoio (`<= 5 min`). Introdotta una finestra di grazia prima di spostare una corsa in `Corse passate` (3 min per bus in ritardo, 2 min senza telemetria live, 1 min live in orario).
- **Fix linea progresso treno (`TrainRouteProgress.tsx`)**: corretto il clamp di `intermediateStoppedStation` che riportava erroneamente l'icona del treno prima della stazione di salita (`pDep`) quando il treno era già partito e fermo in una stazione successiva.
- **Pulizia timeline e pulsanti su mancata coincidenza mezzi (`TransitBoardCard.tsx`, `viaggio.tsx`, `commuter.ts`)**: quando nessun mezzo arriva in tempo per il treno selezionato (`noOnTimeTransit`), nascosti sulla timeline i tratti a piedi iniziale/finale con i relativi orari live e il badge durata della tappa mezzi; corretto l'overflow di testo e icone nel pulsante `Passa al prossimo (...)` e rinominato il pulsante inferiore in `"Mostra prossimi mezzi"` / `"Nascondi prossimi mezzi"`.

## 3.0.8

### Mezzi Urbani e Percorsi Pedonali in Stazione
- **Ranking mezzi consigliati bilanciato (`transitBoardService.ts`)**: sostituito in `pickMoreEfficient` il veto rigido sulla camminata con `computeEfficiencyScore`, che bilancia arrivo prima a destinazione (`1.0×`), durata totale porta-a-porta inclusi tutti i tratti a piedi (`0.65×`), camminata totale (`0.25×`) e cambi (`2.0×`), privilegiando la corsa che fa arrivare prima nel minor tempo complessivo senza trascurare la camminata a parità di tempi.
- **Calcolo pedonale reale per stazione e binario (`drivingRouter.ts`, `commuterOptimizer.ts`, `transitBoardService.ts`, `viaggio.tsx`)**:
  - Aggiunti `resolveStationParkingWalkMinutes` e `getCachedStationParkingWalkMinutesSync` (`drivingRouter.ts`, cache 30 giorni `@studici_station_parking_walk_v3`) che recuperano la geometria OSM reale della stazione tramite `api.openstreetmap.org/api/0.6/map.json` (con fallback Overpass): marciapiedi `railway=platform` con `ref`, sottopassaggi/scale (`tunnel=yes`, `highway=steps`) e parcheggio pubblico più vicino (`amenity=parking`). Quando ViaggiaTreno fornisce il binario del treno (`platformActual` / `platformPlanned`), il percorso pedonale reale viene calcolato direttamente da quel binario su OSRM foot (+35s per discesa/rampe in presenza di sottopassaggi o binari intermedi), restituendo `0 min` se il parcheggio è adiacente (`< 20m`) o assente e sostituendo i `3 min` fissi al ritorno (`commuterOptimizer.ts`, `viaggio.tsx`).
  - Rimosso il minimo fisso `minPlatformWalk` (`3 / 2 / 1 min`) in `transitBoardService.ts` alla partenza dalle stazioni ferroviarie e aggiornato `calculateRealWalkMinutes` per restituire `0 min` sotto i `20m`, usando esclusivamente il tempo pedonale reale tra binario/stazione e fermata.

## 3.0.7

[Aggiornamento obbligatorio]

### Treni, Viaggio e Consiglio Smart
- **Compensazione automatica arrivo anticipato RFI sull'azione successiva (`commuter.ts`, `trenitaliaApi.ts`, `commuterOptimizer.ts`)**: aggiunti su `LiveTrainInfo` i campi `isDestinationTerminus` e `arrivedEarlyByMinutes` e introdotto `computeRfiEarlyArrivalCompensationMinutes` sui treni arrivati oggi: aggiunge `+2 min` sui capolinea e sui grandi nodi ferroviari con piazzali lunghi (Termini, Tiburtina, Ostiense, Orte, ecc.) e compensa fino a `+2 min` sulle fermate intermedie solo quando `arrivoReale` risulta in anticipo rispetto al programmato. L'orario di arrivo sulla card treno resta invariato, mentre la compensazione si applica al buffer camminata verso l'auto al ritorno (inclusa stima MapKit e arrivo a casa) e al `minDepartureTime` dei mezzi urbani all'andata.
- **Auto-rimozione avviso cambio orario ferroviario (`trenitaliaApi.ts`)**: in `getRailTimetableChangeNotice` l'avviso dopo il cambio orario (estivo 2ª domenica di Giugno / invernale 2ª domenica di Dicembre) scompare automaticamente appena i treni del nuovo orario sono regolarmente caricati (`availableTrainsCount > 5`), restando visibile solo in caso di feed temporaneamente ridotti (`<= 5`) o alla vigilia prima del cambio.
- **Consiglio treno smart al rientro solo con guadagno netto (`commuterOptimizer.ts`, `CommuterConfigModal.tsx`)**: in `calculateReturnItinerary` il rientro smart viene proposto esclusivamente se i minuti di lezione persi sono strettamente inferiori ai minuti guadagnati sull'arrivo (`lostMins < savedArrMins`, `netGainMins > 0`), aggiornando anche la descrizione dell'opzione nelle impostazioni viaggio.
- **Animazione stella preferiti sullo slider (`viaggio.tsx`)**: aggiunta animazione `Reanimated` (`width`, `opacity`, `scale`) sul pulsante `★` del filtro preferiti nello slider treni quando si aggiunge la prima preferenza o si rimuove l'ultima.

## 3.0.6

[Aggiornamento obbligatorio]

### Icona App
- **Nuova icona app (`scripts/generate-icons.js`, `assets/images/icon.png`, `assets/images/splash-icon.png`)**: rigenerate l'icona principale (`1024×1024`), la splash icon, la favicon e le icone adattive Android su sfondo piatto uniforme Rosso Sapienza (`#822433`) con spirale sfumata `#ffffff → #a1a1aa`, colonna centrale bianca e accenti ambra/argento allineati al logo della schermata di avvio.

## 3.0.5

[Aggiornamento obbligatorio]

### Treni e Mezzi Urbani
- **Fix scomparsa treni in corsa dallo slider (`trenitaliaApi.ts`)**: unificata la chiave della cache giornaliera (`all_v5` tramite `buildFullDayCacheKey`) con merge monotonico (`mergeDailyRailTrains`, `mergeIntoFullDayRailCache`) che impedisce a refresh successivi di rimuovere treni già osservati oggi (es. corse in ritardo temporaneamente escluse da Transitous o già partite da ViaggiaTreno `/partenze`). Privilegiati `scheduledStartTime`/`scheduledEndTime` per gli orari programmati GTFS, aggiunto backfill giornaliero da ViaggiaTreno, migliorata la priorità dei candidati in `arrMap` e introdotto `buildLiveTrainFromAndamento` per recuperare corse selezionate o preferenziali ancora in viaggio.
- **Feed GTFS-RT diretto Roma Mobilità / ATAC (`romaGtfsRtService.ts`, `transitBoardService.ts`)**: aggiunto il decoder Protobuf pure TypeScript per `rome_rtgtfs_trip_updates_feed.pb` (cache 45s, stale 3m, `If-Modified-Since`) e applicato in parallelo in `transitBoardService.ts` sull'area di Roma in modalità live odierna (`applyRomaGtfsRtOverlayToItineraries`), allineando gli orari reali ATAC anche ai capolinea (`seq=1`).
- **Filtro rapido `Solo preferiti` nello slider treni (`viaggio.tsx`)**: integrato sul bordo sinistro del binario slider (`trainChipsTrackInner`) un pulsante compatto `★` (con conteggio se > 1) visibile quando il giorno e la direzione attivi hanno treni preferenziali. Attivandolo, slider e pulsanti `Treno prima` / `Treno dopo` scorrono esclusivamente tra i treni preferenziali di quel frangente, passando automaticamente al primo preferenziale utile se il treno attuale non lo è.

### Swipe Azioni, Promemoria, Documenti e Lezioni Manuali
- **Swipe progressivo con feedback aptico (`SwipeActionsRow.tsx`, `index.tsx`, `settings.tsx`, `NotesRegistryModal.tsx`)**: introdotto `SwipeActionsRow` con pulsanti circolari a comparsa progressiva, full-swipe con allungamento dell'azione primaria e aptico tramite `expo-haptics`, auto-chiusura dopo 4s e reset al cambio giorno/tab. Applicato a:
  - Card lezioni in `Orari` (`index.tsx`): `⋯` (Presenza / Esclusione) per tutte le lezioni, più Matita e Cestino per le manuali (rimossa l'azione di modifica dal badge `Manuale` e bloccato il pager giorni durante lo swipe sulla card).
  - Registro presenze e modale `Documenti e link` in `settings.tsx` (Modifica + Elimina).
  - Registro promemoria in `NotesRegistryModal.tsx` (Completa, Modifica, Elimina).
- **Fix sollevamento long-press `ContextMenu` (`CardContextMenu.tsx`, `NoteItemContextMenu.tsx`, `DocumentContextMenu.tsx`, `NotesRegistryModal.tsx`, `settings.tsx`)**: applicati `clipShape` e `contentShape(..., 'contextMenuPreview')` con il raggio arrotondato della card e sfondo opaco `#1c1c1e` su card promemoria e documenti/link, eliminando il distacco visivo tra contenuto interno e bordo esterno durante la pressione prolungata.
- **Registro Promemoria e Nuova Nota (`NotesRegistryModal.tsx`, `NoteEditModal.tsx`, `StudICIAlarmsModule.swift`)**: rimossa la pill filtro `Promemoria` (restano `Tutte`, `Lezioni`, `Giorni`) con indicatore avviso compatto inline nelle card; in `NoteEditModal.tsx` introdotti `SegmentedControl` (`Lezione` / `Giorno intero`), slider giorni allineato a `Orari` (`LUN–VEN` per lezioni, `LUN–DOM` per giorno intero), lista lezioni del giorno con selezione dedicata e `presentCalendarDatePicker` nativo iOS (`UICalendarView` in popover ancorato alla pillola data) che disabilita e opacizza i giorni in cui la materia selezionata non si svolge.
- **Restyling Nuova / Modifica lezione (`ManualEventModal.tsx`)**: unificati gli orari `Inizio` → `Fine` con durata compatta (`Xh`) e preset rapidi in una singola riga scorrevole nella stessa card, aggiornata la sezione `RIPETIZIONE` con indicatori circolari a destra e risolta la chiusura errata che faceva sbordare la sezione `LEZIONI PROGRAMMATE` (ora sezione separata con card arrotondate e barra colore materia).
- **Modale Dettagli documenti/link e Dati studente (`settings.tsx`, `NativeSheetModal.tsx`)**: applicato il colore tema al `SegmentedControl` in `Dettagli` e `Nuovi elementi`, aggiornato il pulsante `Elimina elemento` a `NativeActionButton` rosso arrotondato, risolto il blocco del tasto `X` (`xmark`) e aggiunta la chiusura nativa (`dismissRef`) dopo la conferma di eliminazione. Rimosso il pulsante testuale `"Modifica"` dall'intestazione `DATI STUDENTE` (modifica accessibile via long-press su Matricola/Email).

## 3.0.4

[Aggiornamento obbligatorio]

### Auto, Traffico e Percorsi
- **Calcolo tempi auto allineato ad Apple Maps e margine prudenziale (`StudICIAlarmsModule.swift`, `drivingRouter.ts`, `commuterOptimizer.ts`, `CommuterConfigModal.tsx`)**: in `discoverBaseDrivingRoutes` e `evaluateSavedRoutesTraffic` la stima primaria usa la rotta diretta A→B di `MKDirections.calculate(alternates: true)` con matching geometrico/nominale (`findMatchingFreshRoute`), riservando il calcolo tramite waypoint solo come fallback per alternative non restituite nella top-N (con avanzamento sequenziale di `departureDate` tra gli spezzoni). Estesa la finestra Live a `-5 min .. +30 min`, eliminato il doppio arrotondamento e il clamp forzato sul tempo base, introdotto il TTL di 14 giorni sulla cache delle 03:00 (`@studici_mapkit_base_routes_v5`), limitata la penalità meteo Open-Meteo alle sole partenze non-live e introdotto un secondo passaggio di rifinitura sull'orario di partenza in andata quando il ritardo è `>= 8 min`. Aggiunta la media prudenziale sempre attiva tra stima MapKit ed estremo superiore pessimistico (`computePessimisticMarginSeconds`).
- **Conservazione percorso auto fisso al cambio posizione (`CommuterConfigModal.tsx`, `drivingRouter.ts`)**: cambiare indirizzo di partenza, coordinate o stazione non resetta più `routeSelectionMode` da `"fixed"` ad `"auto"`, mantenendo la modalità fissa abbinata al nuovo percorso principale della nuova tratta.

### Treni, Mezzi Urbani e Amici di Viaggio
- **Stato `N.D.` ViaggiaTreno e avviso cambio orario ferroviario (`trenitaliaApi.ts`, `viaggio.tsx`)**: intercettato esplicitamente lo stato `N.D.` / `NON_DISPONIBILE` in `applyAndamentoToTrain` e `crossCheckStationBoardForTrain` prima del calcolo di ritardi dall'orologio locale (senza alterare i treni regolarmente fermi in stazione con ritardo numerico valido). Aggiunto `getRailTimetableChangeNotice` che calcola dinamicamente ogni anno la 2ª domenica di Giugno e di Dicembre mostrando un avviso nella card treno nei giorni di cambio orario ferroviario (in evidenza quando i feed GTFS espongono temporaneamente poche corse).
- **Giorni feriali senza lezioni e tendina `Corse passate` (`commuterOptimizer.ts`, `TransitBoardCard.tsx`)**: rimosso da `getTargetLectureForDate` il fallback fittizio su `Aula 1 (Sede Ariosto)` nei giorni feriali privi di lezioni, gestendoli in modalità stazione-stazione come il fine settimana. In `TransitBoardCard.tsx` l'apertura di `Corse passate` lascia visibili le `Linee consigliate` senza spostare verso l'alto la schermata.
- **Coincidenze multiplayer e pannello `Amici di viaggio` (`commuterFriendsService.ts`, `commuterRoom.ts`, `FriendsSheet.tsx`, `viaggio.tsx`)**: le coincidenze certificate di giornata applicano la mutua esclusione tra treni preferenziali (compatibili con la fascia oraria reale della giornata) e treno standard di giornata, preservando i treni standard già partiti rispetto a corse successive e filtrando falsi match oltre 180 min di scarto. Ristrutturato `FriendsSheet.tsx` in 3 sezioni per giorno e direzione (`SUL TUO TRENO`, menu a tendina `Treni scelti dagli amici` raggruppati per treno senza esporre le preferenze altrui, e `Treni in comune`), con pallino verde sotto `LUN`–`VEN` visibile esclusivamente in presenza di coincidenze certificate. Nella card treno (`viaggio.tsx`) il banner verde `"Sul tuo treno con..."` appare solo quando il treno selezionato sullo slider corrisponde a quello con l'icona amici.

### Orari, Lezioni Manuali e Aule
- **Suggerimenti aule di Ingegneria dal catalogo ufficiale Sapienza (`sapienzaRoomsCatalog.ts`, `classroomLocations.ts`, `ManualEventModal.tsx`, `index.tsx`, `aule.tsx`)**: aggiunto il parser PDF pure TypeScript in `sapienzaRoomsCatalog.ts` che scarica direttamente dal sito Sapienza (`Allegato_Elenco_Aule.pdf`, cache 30 giorni) le aule ufficiali di Ingegneria (`RM002–RM018`, `RM025`, `RM031–RM041`, `RM081`, `RM102`, `LT005`). In `ManualEventModal.tsx` il campo `Aula` mostra prima le aule del corso attivo e sotto le altre aule di Ingegneria in formato `Edificio: <CODICE> • <Via>`, con priorità alla via ufficiale del catalogo e deduplicazione dinamica (`areSameClassroom`) tra nomi brevi del foglio del corso e nomi estesi del catalogo.
- **Fix lezioni manuali e aggiornamento istantaneo al cambio corso (`index.tsx`, `aule.tsx`, `settings.tsx`)**: corretto `loadManualEvents` affinché l'inserimento o la modifica del docente compaia subito senza riavviare l'app; spostata l'icona nota accanto al badge `Manuale` quando manca l'aula; sostituito l'ordinamento lessicografico con ordinamento numerico in minuti eliminando il salto iniziale in alto delle lezioni manuali al ritorno su `Orari`. Sottoscritte `Orari` e `Aule` a `subscribeToDegreeChanges` (con invalidazione cache in `settings.tsx`) per aggiornare istantaneamente orari, canali, aule e viaggio al cambio corso o al download di nuovi dati.

## 3.0.3

### Rate, Contributi e Calendario Avvisi
- **Gestione dinamica rate e contributi Sapienza (`tuitionFees.ts`, `TuitionFeesModal.tsx`, `settings.tsx`)**: aggiunta nel Profilo la sezione **Rate e contributi** che estrae automaticamente da `uniroma1.it/it/pagina/contributi-e-agevolazioni` anno accademico, 1ª/2ª/3ª rata (gestendo eventuali proroghe), verifica ISEE su Infostud, termine di regolarizzazione, sanzioni per ritardo e guide opzionali su agevolazioni ed esoneri. Permette di segnare i pagamenti effettuati con barra di avanzamento e impostare multi-avvisi (di default 1 e 2 giorni prima sulle rate future non pagate) con i 4 preset tutto il giorno di Apple Calendario (`Giorno stesso`, `1 giorno prima`, `2 giorni prima`, `1 settimana prima`).
- **Calendario unificato `StudICI - Avvisi` e multi-avviso su Note (`appleCalendar.ts`, `notesStorage.ts`, `NoteEditModal.tsx`)**: rinominato il calendario gestito da `StudICI - Scioperi` a `StudICI - Avvisi` (con migrazione automatica in-place per i calendari esistenti) unificando gli avvisi di scioperi, rate e note. In `NoteEditModal.tsx` e `notesStorage.ts` gli avvisi delle note vengono ora sincronizzati sul calendario `StudICI - Avvisi` con supporto al multi-avviso: le note `Giorno intero` usano i 4 preset tutto il giorno senza orario, mentre le note `Lezione` mantengono i preset orari ancorati alla lezione.

### Calendario Accademico, Avvio e Aule
- **Pre-idratazione all'avvio, banner compatto e chiusure multi-giorno (`academicCalendar.ts`, `tuitionFees.ts`, `StartupCheckScreen.tsx`, `_layout.tsx`, `index.tsx`, `aule.tsx`, `AcademicCalendarModal.tsx`)**: aggiunti `warmAcademicCalendarFromCache()` e `warmTuitionFromCache()` durante lo startup per eliminare il ritardo di comparsa all'apertura. Il banner `CALENDARIO ACCADEMICO` in `Orari` e `Aule` mostra sempre il periodo didattico corrente in formato compatto (`1° Semestre · GG/MM/AAAA – GG/MM/AAAA`) con sotto l'eventuale festività o chiusura del giorno (`Oggi: ...`). Le chiusure prolungate (Natale, Pasqua, chiusura estiva) usano una colorazione distinta (`#2dd4bf`) dalle singole festività (`#38bdf8`) sia nei banner sia in `AcademicCalendarModal.tsx`.
- **Tag materie in `Aule` (`aule.tsx`)**: rimosso il limite fisso di larghezza (`maxWidth: 195`) sulle pillole delle materie così ogni materia utilizza fino all'intera larghezza della riga andando sulla riga successiva se non entra affiancata, e tronca solo oltre la riga piena.

## 3.0.2

[Aggiornamento obbligatorio]

### Calendario Accademico e Lezioni
- **Chiusure ufficiali e ponti Sapienza (`academicCalendar.ts`, `AcademicCalendarModal.tsx`)**: aggiunta l'integrazione delle chiusure ufficiali dell'ateneo tramite le pagine `calendario-chiusure-anno-{anno}` e discovery automatica da `uniroma1.it/it/pagina/asilo-nido`, includendo i singoli giorni di ponte (`Ponte · chiusura Sapienza`) e i periodi di chiusura natalizia ed estiva. In `AcademicCalendarModal.tsx`, le festività e chiusure consecutive che formano un ponte sono collegate da una linea verticale continua e la modale ha ricevuto una spaziatura interna ampliata.
- **Banner `CALENDARIO ACCADEMICO` e fine semestre lezioni manuali (`index.tsx`, `aule.tsx`, `manualEvents.ts`, `ManualEventModal.tsx`)**: il banner in `Orari` (`index.tsx`) e `Aule` (`aule.tsx`) è stato rinominato in `CALENDARIO ACCADEMICO`, legge le date esclusivamente dai cicli di lezioni reali di `academicCalendar.ts` ed è ora cliccabile anche in `Aule`. Anche la fine semestre automatica per le lezioni manuali (`manualEvents.ts`, `ManualEventModal.tsx`) utilizza i cicli reali del calendario accademico invece dei dati presenti sui fogli orario.
- **Rimozione voce dal Profilo (`settings.tsx`)**: rimossa la riga `Calendario accademico` dalla sezione Corso, mantenendo l'accesso dal banner in `Orari` e `Aule`.

### Viaggio e Note
- **Riquadro `Consigliato` dei mezzi (`viaggio.tsx`)**: uniformati sfondo e bordino dei box `Consigliato` (anteprima e pagina attiva) allo stile blu delle card consigliate di `TransitBoardCard.tsx`, sostituendo la colorazione dei tratti a piedi.
- **Mesi completi nelle note (`NoteEditModal.tsx`, `ContextNotesListModal.tsx`, `NotesRegistryModal.tsx`)**: sostituiti i nomi abbreviati dei mesi con il nome completo (`Gennaio`–`Dicembre`) nei titoli giorno, nell'anteprima promemoria e negli elenchi note.

## 3.0.1

### Calendario Accademico e Sessioni Esami
- **Calendario accademico automatico (`academicCalendar.ts`, `AcademicCalendarModal.tsx`, `index.tsx`, `viaggio.tsx`, `settings.tsx`, `appleCalendar.ts`)**: aggiunta l'estrazione automatica (con cache locale di 24 ore e discovery del link aggiornato da `ici.web.uniroma1.it/it/studenti-iscritti` con fallback su `/node/57`) di cicli di lezioni, sessioni esami ordinarie e straordinarie, sospensioni didattiche, chiusure Sapienza (Natalizia ed Estiva) e festività nazionali incluso il Santo Patrono di Roma. Nel profilo (`settings.tsx`) è disponibile la voce **Calendario accademico** con stato corrente e modale riepilogativo (`AcademicCalendarModal.tsx`). In `Orario` (`index.tsx`) e `Viaggio` (`viaggio.tsx`), durante sessioni d'esame, festività o sospensioni viene mostrato un banner di stato sopra alle lezioni — che restano sempre consultabili anche in anteprima quando viene pubblicato il semestre successivo — disattivando l'indicatore live `IN CORSO` sulle lezioni. In `appleCalendar.ts` le ricorrenze usano le date reali di inizio e fine del semestre.

### Auto, Percorsi Multipli e Mappa
- **Tempo base 03:00 Apple MapKit, waypoint e percorsi multipli (`StudICIAlarmsModule.swift`, `drivingRouter.ts`, `commuterOptimizer.ts`, `CommuterConfigModal.tsx`, `viaggio.tsx`)**: sostituito il modello statistico auto con `MKDirections` (`discoverBaseDrivingRoutes` con tempo base alle `03:00` e `evaluateSavedRoutesTraffic` via `calculateETA` vincolato ai waypoint di massima divergenza su giorno e ora esatti del treno, più fattore meteo Open-Meteo). Aggiunta la scelta tra modalità **Automatica** e percorsi stradali fissi nella nuova schermata mappa `CarRoutePickerScreen` (`CommuterConfigModal.tsx`) con polilinee di tutte le alternative (260 punti nativi Apple Maps / fallback OSRM), tempi separati Andata/Ritorno e ritardo traffico integrato nella card auto (`viaggio.tsx`).

### Treni e Mezzi Urbani
- **Tracking corse live, Corse passate e ritardi per tratta (`transitBoardService.ts`, `TransitBoardCard.tsx`, `TransitDepartureModal.tsx`, `viaggio.tsx`)**: aggiunta l'espansione in avanti fino a `+30 min` per fasce non live, il tracking manuale della corsa (`Segui` in `TransitDepartureModal.tsx` con banner persistente fino all'arrivo), la sezione `Corse passate` con finestra dinamica, archivio di sessione per le corse appena partite, orari reali/programmati e stati per singola tratta nelle soluzioni con cambio. Risolta la riconciliazione dei ritardi sulle tratte multiple e la duplicazione del badge ritardo.
- **Gestione nessun mezzo in tempo al ritorno (`TransitBoardCard.tsx`, `viaggio.tsx`)**: quando nessuna corsa raggiunge la stazione entro la partenza del treno, viene mostrato un avviso con l'orario del primo arrivo, il pulsante rapido `Passa al prossimo` per selezionare il treno successivo e la lista mezzi collassabile.
- **Origine reale treni, fix fuso orario UTC e ViaggiaTreno (`trenitaliaApi.ts`, `TrainRouteProgress.tsx`, `commuterOptimizer.ts`, `transitBoardService.ts`, `commuterFriendsService.ts`)**: aggiunta la risoluzione dell'origine reale dei treni nei giorni futuri tramite Transitous `/api/v5/trip` e ViaggiaTreno; sostituito `.toISOString().slice(0, 10)` con `formatLocalIsoDate` per evitare errori di data tra `00:00` e `01:59` nel calcolo smart; corretto `crossCheckStationBoardForTrain` usando la data corrente live per eliminare falsi `"Info non disponibili"` su treni in viaggio; rese immediate le coincidenze amici alla richiesta/accettazione in `commuterFriendsService.ts`.
- **Badge Consigliato e cambio giorno (`commuterOptimizer.ts`, `TransitBoardCard.tsx`, `viaggio.tsx`)**: propagata la linea esatta della corsa ottimale nel badge `Consigliato` (posizionato sotto `Con i mezzi / A piedi`) e allineate le anteprime dei giorni adiacenti alla pagina attiva eliminando i lampeggi al cambio giorno.

### Parsing Orari e Aule
- **Pulizia generalizzata materie/docenti e rimozione fallback statici (`aiParser.ts`, `scraper.ts`, `classroomLocations.ts`, `aule.tsx`)**: aggiunti `cleanSubjectText`, `cleanTeacherText` e `sanitizeScheduleData` (eseguiti sia in scraping sia in lettura cache) per rimuovere trattini separatori (`---`) e codici edificio/aula trapelati nel titolo materia (es. `(RM031 AULA 4)`). Rimossi da `classroomLocations.ts` e `aiParser.ts` i fallback statici su `RM018` (Castro Laurenziano) e `RM006` (Scarpa) che generavano aule inesistenti e falsi duplicati giornalieri su corsi con sedi diverse.
- **Organizzazione e layout schermata Aule (`aule.tsx`)**: raggruppate eventuali aule con eccezioni giornaliere (es. `lunedì`, `martedì`) in sottosezioni dedicate (`SOLO LUNEDÌ`, `SOLO MARTEDÌ`, ecc.), abilitato il ritorno a capo sui nomi edificio lunghi per evitare sovrapposizioni con la freccetta destra, eliminato il doppio spinner al pull-to-refresh e centrato verticalmente lo stato di caricamento.

### Interfaccia, Onboarding e Modali
- **Impostazioni Viaggio, Onboarding e uniformazione modali (`CommuterConfigModal.tsx`, `OnboardingCourseSelector.tsx`, `CommuterSegmented.tsx`, `inputField.ts`, `theme.ts`, `_layout.tsx` e modali in `src/components/`, `index.tsx`, `settings.tsx`)**: ristrutturate le sezioni di `CommuterConfigModal.tsx` e `OnboardingCourseSelector.tsx` con tratta treno compatta, lista stazioni raggruppata, selettore `Auto / No mezzi` con `Margine di sicurezza` condiviso, pulsante `Salta` e stile testo uniforme per i campi di ricerca (`inputField.ts`). Uniformati sfondo e bordi delle card interne a tutti i modali (`UNIFORM_MODAL_CARD_BG`, `UNIFORM_MODAL_CARD_BORDER` in `theme.ts`) e aggiunto il precaricamento dei font `Ionicons` in `_layout.tsx` prima della chiusura dello splash screen.

## 3.0.0

[Aggiornamento obbligatorio]

### Amici di viaggio
- **Sistema richieste di amicizia e coincidenze treni (`commuterFriendsService.ts`, `commuterRoom.ts`, `FriendsSheet.tsx`, `FriendsProfileModal.tsx`, `viaggio.tsx`, `settings.tsx`)**: introdotto il profilo pendolare automatico con codice amico permanente `SC-XXXXXX` su Firebase RTDB (`sync/commuter_friends/`), gestione richieste in entrata/uscita e rimozione amici dal profilo (`FriendsProfileModal.tsx`), con polling leggero via `ETag` e pubblicazione deduplicata. In `viaggio.tsx` aggiunti il pulsante header con badge per richieste in arrivo o amici sullo stesso treno, il banner nella card treno, i mini-avatar sulle chip dello slider treni e la modale `FriendsSheet.tsx` con switcher `Andata / Ritorno`, slider giorni `LUN–VEN` con scorrimento orizzontale, coincidenze esatte (*"Sul tuo treno"*) e *"Altri treni in comune"* con selezione diretta e priorità ai propri treni preferiti.

### Traffico Auto Dinamico e Meteo
- **Apple MapKit live e meteo Open-Meteo (`StudICIAlarmsModule.swift`, `modules/studici-alarms/src/index.ts`, `drivingRouter.ts`)**: aggiunta `getDrivingTrafficETA` via `MKDirections.calculateETA` per rilevare su iOS il traffico live reale (incidenti, deviazioni, code) da 1 ora prima della partenza, con cache RAM dedicata. Integrata `fetchRouteDrivingWeather` (Open-Meteo live e previsionale orario per pioggia, temporali, nebbia, neve/ghiaccio e vento forte) e potenziata `analyzeRouteFluency` rimuovendo il tetto fisso di 6 minuti di coda, ampliando le fasce di punta (`07:15–09:00` e `16:45–19:15`) e includendo il fattore buio + maltempo per i giorni futuri e le partenze oltre 1 ora.

### Viaggio, Treni e Mezzi Urbani
- **Fluidità slider giorni e treni (`viaggio.tsx`, `commuterOptimizer.ts`)**: migrato lo scroll orizzontale dei giorni a `Animated.ScrollView` con `useNativeDriver: true`, windowing delle pagine adiacenti e commit di stato a fine animazione; sostituita `LayoutAnimation` al cambio treno con transizione direzionale nativa e rimossa la prop `contentOffset` dinamica dallo slider treni per eliminare il rimbalzo all'indietro. Disabilitati i consigli Smart (Andata/Ritorno) quando è impostato un treno preferito per quel giorno/direzione.
- **Treni non ancora partiti, cache e cambio stazioni (`trenitaliaApi.ts`, `commuterOptimizer.ts`, `viaggio.tsx`, `TransitBoardCard.tsx`)**: sostituita `signedMinutesDiff` con `sameDayMinutesElapsed` in `isAndamentoAnomalousOrND` e `crossCheckStationBoardForTrain` per evitare che i treni futuri a oltre 12 ore risultino `"Info non disponibili"` invece di `"Non partito"`. Introdotta la scadenza della cache giornaliera oltre le 3 ore (`VIAGGIO_STALE_DATA_MS`), l'invalidazione completa di cache e tabelloni al cambio stazioni con ricalcolo immediato e, nei giorni feriali live a lezioni terminate, la visualizzazione della tappa aula con orario stimato e badge `"Lezione terminata"`.
- **Tabellone mezzi e filtro Cotral (`transitBoardService.ts`, `TransitBoardCard.tsx`)**: esclusi i bus Cotral (`isCotralTransitLeg`, inclusi i codici linea `FG...`), rimossa la chevron nella riga direzione quando il countdown non è presente, formattati i tempi oltre 59 minuti come `tra XhYm` e aggiunta la cache GPS in memoria di 60 secondi (`lastGpsFixCache`).

### Profilo e Impostazioni
- **Cloud Sync, Dati Studente e selettore stazioni (`settings.tsx`, `StudentInfoModal.tsx`, `OnboardingCourseSelector.tsx`, `CommuterConfigModal.tsx`, `NativeActionButton.tsx`)**: disabilitato il pulsante `"Sincronizza"` Cloud (sia nel profilo sia nella modale) quando non risultano dispositivi associati, allineandone stile e stato disabilitato al pulsante di Calendario Apple; uniformata la modale `StudentInfoModal.tsx`, centrata l'icona nei pulsanti circolari icon-only di `NativeActionButton.tsx` e risolto il problema di sovrapposizione dell'intestazione sopra la barra di ricerca nel selettore stazioni.

## 2.0.4

[Aggiornamento obbligatorio]

### Prestazioni e Navigazione Sezione Viaggio
- **Caricamento progressivo e parallelizzazione (`commuterOptimizer.ts`, `transitBoardService.ts`, `trenitaliaApi.ts`, `transitClosestStopHelper.ts`, `transitRoadwayRouter.ts`, `viaggio.tsx`)**: introdotta la callback `onPreliminaryItinerary` per mostrare a schermo Hero Card, card treno, slider e timeline tappe non appena termina la risoluzione del treno, aggiornando poi silenziosamente tabellone mezzi e consiglio smart. Parallelizzati il tabellone del treno selezionato e la valutazione dei candidati smart (tramite modalità leggera `fastTimingOnly` su `getStationTransitBoard`), aumentata la concorrenza in `fetchCloserCorridorItineraries` evitando doppie richieste `/api/v5/trip`, anticipato il caricamento delle cache disco in `findOptimalCommuterTrain`, riutilizzata `stationDeparturesCache` in `crossCheckStationBoardForTrain` ed esteso il prefetch `andamentoTreno` ai treni `±1`/`±2`.
- **Switch immediato tra giorni, direzioni, lezioni e treni (`viaggio.tsx`, `TransitBoardCard.tsx`)**: indicizzati gli itinerari in cache su chiave `_auto`, indice lezione reale e singolo treno (`_train_<num>`), reso sempre attivo l'aggiornamento ottimistico al tap su una chip treno, aggiunti `contentOffset` iniziale e posizionamento sincrono su lista lezioni e slider treni al cambio giorno/direzione, popolati in background la direzione opposta e gli altri giorni della settimana (mantenendo lo scorrimento animato fluido con anteprime leggere complete di scioperi, tratta treno e consiglio smart) e resa sincrona durante il render la lettura di `transitBoardMemoryCache` in `TransitBoardCard.tsx`.

### Treni, Traffico e Consiglio Smart
- **Semafori reali nel calcolo del traffico (`trafficSignals.ts`, `drivingRouter.ts`, `transitBoardService.ts`)**: nuovo modulo `trafficSignals.ts` che conta i semafori OSM (`highway=traffic_signals`) lungo la polilinea tramite Overpass (con server alternativo `overpass.kumi.systems`, clustering a 30 m e cache persistente `studici_traffic_signals_v1` di 365 giorni) per stimare il ritardo semaforico in auto (`analyzeRouteFluency`) e sostituire la stima statica degli incroci sul trasporto urbano (`analyzeTransitRouteFluency`).
- **Stabilità Consiglio treno smart al ritorno e treni pre-partenza (`commuterOptimizer.ts`, `transitBoardService.ts`, `trenitaliaApi.ts`, `viaggio.tsx`)**: corretto il filtro di convenienza e la coerenza della cache per i candidati smart di ritorno (evitando il riuso tra query con `minDepartureTime` e query a ritroso `preferLatestBeforeDeadline` e ancorando la finestra di `fetchCloserCorridorItineraries` ai 45 minuti precedenti al treno). Ripristinato lo stato `"Non partito"` sui treni con partenza futura in `isAndamentoAnomalousOrND()` e `crossCheckStationBoardForTrain()`, e corretta al ritorno la gestione dei treni antecedenti alla lezione o già passati (calcolo completo delle ore perse, orario di partenza reale e tabellone mezzi non live sulla fascia passata).
- **Controlli impostazioni viaggio (`CommuterConfigModal.tsx`, `OnboardingCourseSelector.tsx`)**: aggiunti `Switch` on/off per `Consiglio treno smart` (con pill `10m`/`15m`/`20m`/`30m` e selettore `+`/`-`), `Margine di sicurezza` e `Anticipo in aula` sia nelle impostazioni sia nella configurazione iniziale.

### Mezzi Urbani
- **Allineamento card mezzi e ritardi nelle Corse precedenti (`TransitBoardCard.tsx`, `transitBoardService.ts`)**: fissato l'allineamento uniforme delle chevron di direzione e traffico su tutte le card senza spostare o tagliare i minuti a destra; sulle tratte con cambio (`isMultiLeg`), pallino e ritardo/anticipo condividono la stessa riga orizzontale dell'orario barrato. Nella sezione `Corse precedenti` rimosso il timer di tempo trascorso e sostituito con l'indicatore di ritardo/anticipo in colorazioni coordinate, estendendo la finestra di calcolo traffico a `[-35m, +65m]`.

## 2.0.3

### Treni e ViaggiaTreno
- **Cross-check tabellone stazione e stato N.D. (`trenitaliaApi.ts`, `TrainRouteProgress.tsx`, `viaggio.tsx`, `commuter.ts`)**: intercettate le risposte `andamentoTreno` vuote, `N.D.` o con orario di arrivo superato senza `arrivoReale` valorizzato (`isAndamentoAnomalousOrND()`, `crossCheckStationBoardForTrain()`). In questi casi viene interrogato il tabellone della stazione (`/arrivi` della discesa o `/partenze` della salita): se il tabellone conferma arrivo, ritardo o avvisi diventa la fonte primaria; altrimenti lo stato passa a `telemetry_unavailable` con badge `"Info non disponibili"` senza badge di ritardo, orari mostrati come programmati con indicazione `"N.D."` e barra di progresso in stato neutro inattivo.
- **Centratura slider treni (`viaggio.tsx`)**: corretto lo scorrimento dello slider dei treni all'avvio, al cambio tab `Andata` ↔ `Ritorno` e al tap su `Treno prima` / `Treno dopo` tramite reset sincrono delle misure al cambio contesto (`lastSliderLayoutContextRef`), limite massimo basato su `onContentSizeChange` e retry automatico finché i layout delle chip non sono pronti.
- **Selezione treno standard e wrapping card finale (`trenitaliaApi.ts`, `commuterOptimizer.ts`, `viaggio.tsx`)**: rimossa la tolleranza `+3` minuti nella selezione automatica outbound e aggiunto un controllo post-risoluzione sul tabellone reale dei mezzi urbani (`getStationTransitBoard`) in modo che, se il treno standard fa arrivare in aula dopo l'inizio della lezione, venga selezionato automaticamente il treno precedente utile. Aggiunto inoltre il wrapping completo (`maxWidth: "100%"`, `flexShrink: 1`) su badge e note della card finale di arrivo a lezione.

### Mezzi Urbani e Dettaglio Corsa
- **Anticipi live e layout card mezzi (`transitBoardService.ts`, `TransitBoardCard.tsx`, `TransitDepartureModal.tsx`)**: preservati gli anticipi negativi GTFS-RT (`-Xm`), assegnando il pallino verde (`#10b981`) esclusivamente alle corse in anticipo e rimuovendolo dalle corse semplicemente in orario. Sostituita l'etichetta `"Direzione:"` con l'icona freccia destra e allineata la riga traffico a griglia sotto la direzione (pallino sotto la freccia, `"Traffico moderato"` / `"Traffico intenso"`, chevron allineata a quella superiore della direzione e `+X min` a destra); sulle tratte con cambio (`isMultiLeg`), l'indicatore di ritardo o anticipo è posizionato sotto i badge delle linee. Rimosso infine il badge `+{trafficDelayMins} min traffico` dall'intestazione del riquadro traffico in `TransitDepartureModal.tsx`.

## 2.0.2

### Mezzi Urbani e Dettaglio Corsa
- **Corse precedenti e Recenti aperti persistenti (`transitBoardService.ts`, `TransitBoardCard.tsx`)**: introdotta una chiamata dedicata per le corse partite negli ultimi 30 minuti (`pastDepartures`, `Corse precedenti` in stile grigio con indicazione `"Partito X min fa"`), mantenendo tra le attuali le corse in ritardo non ancora transitate. Aggiunta la persistenza per singolo viaggio dei `Recenti` aperti (`@studici_recent_transit_departures_v1`, reset dopo 2 ore o al cambio giornata) con riaggancio automatico ai dati live, affiancata a `Corse precedenti` in una riga compatta espandibile.
- **Layout card mezzi e allineamento (`TransitBoardCard.tsx`)**: allineati sulla riga primaria badge linea, pallino di stato (senza scritta `"Live"` né riquadro di sfondo) con eventuale `+Xm` e orario all'estrema destra (giallo in linea con il badge e originale barrato sotto, senza pillola durata). Spostati nel riquadro `Direzione:` il countdown compatto (`tra Xm` / `In arrivo` / `ogni Xm` su tutte le corse nella finestra `-3m .. +120m`) a destra e l'eventuale `Ritardo aggiuntivo: ○ ~+Xm traffico` sotto la direzione.
- **Modale mezzi e aggiornamento live (`TransitDepartureModal.tsx`, `TransitBoardCard.tsx`)**: aggiunto l'aggiornamento live automatico e su pull-to-refresh dentro al modale (`onRefreshDeparture`, `Aggiornato alle HH:MM:SS`), rimossa l'intestazione `"IL TUO VIAGGIO"` allineando i badge di stato (`In orario`, `+Xm`, traffico) in alto a sinistra e sincronizzate le `LINEE CONSIGLIATE` con il livello di espansione attivo nella lista.
- **Stabilità GPS in movimento (`transitBoardService.ts`, `TransitBoardCard.tsx`)**: evitato il doppio fetch con annullamento immediato al refresh manuale in modalità GPS e preservate le ultime corse GPS valide della stessa direzione durante il cambio posizione o in caso di risposte vuote transitorie.

### Treni e ViaggiaTreno
- **Stato arrivo e ritardi da tabellone `/arrivi/` (`trenitaliaApi.ts`)**: rimosso il passaggio automatico allo stato `"Arrivato"` basato sul solo orario programmato quando `andamentoTreno` restituisce `N.D.` (gestendo inoltre la risposta vuota a 0 caratteri senza errori di parsing), e integrato il ritardo/stato del tabellone `/arrivi/` della stazione di destinazione in `fetchStationBoardTrains()`.

## 2.0.1

[Aggiornamento non obbligatorio]

### Mezzi Urbani, Ritardi Live e Traffico Dinamico
- **Estrazione ritardi GTFS-RT e contesto live (`transitBoardService.ts`, `commuterOptimizer.ts`, `viaggio.tsx`)**: corretto il calcolo dello scostamento live da MOTIS v5 ricavando i minuti di ritardo anche dalla differenza diretta tra `startTime`/`scheduledStartTime` ed `endTime`/`scheduledEndTime` quando `departureDelay`/`arrivalDelay` non è valorizzato, preservando i riferimenti programmati (`scheduledTime`, `scheduledAlightingTime`, `scheduledArrivalTime`, `scheduledLeaveOriginTime`, `scheduledInVehicleMinutes`) e mantenendo attivo il contesto live anche nella fascia odierna a treno già arrivato.
- **Calcolo dinamico di traffico e affollamento (`drivingRouter.ts`, `transitBoardService.ts`, `disruptionsService.ts`)**: introdotti `analyzeTransitRouteFluency()`, `fetchLiveUrbanWeather()` (Open-Meteo, cache RAM 15m) ed `estimateDynamicTransitCrowding()`. Il traffico stradale non ufficiale viene calcolato esclusivamente nella finestra ravvicinata (`[-5m, +65m]` dall'orario attuale di oggi) e solo quando emergono rallentamenti reali, incrociando geometria su polilinea, calendario feriale/festivo, ritardi GPS osservati sul corridoio (`getObservedCorridorDelay`), meteo live ed eventi di viabilità attivi (`getCachedDisruptionsSync()`), modulando dinamicamente anche il livello di affollamento in caso di pioggia, ritardi o scioperi TPL (`metro` e `rail` esenti dal traffico stradale).
- **Orari in giallo barrati e gerarchia visiva (`TransitBoardCard.tsx`, `TransitDepartureModal.tsx`)**: in lista mezzi (inclusa la barra `ULTIMA CORSA`) e nel modale dettaglio (`IL TUO VIAGGIO`, timeline verticale e card corsa singola/multi-tratta), gli orari e le durate variati sono mostrati in giallo con il valore originale programmato barrato sotto. Separati graficamente il dato ufficiale GPS (`●` pieno: `+Xm live` o `Live`) dal possibile ritardo da traffico (`○` ad anello con badge `~+Xm traffico` / `+X min traffico` nel colore della severità del ritardo) con riquadro dedicato alle considerazioni sul traffico nel modale.

## 2.0.0

### Smart Suggest Andata e Ritorno
- **Calcolo reale su treni e mezzi (`commuterOptimizer.ts`, `commuter.ts`, `viaggio.tsx`)**: esteso e uniformato il sistema Smart Suggest su andata (`computeOutboundItinerary`) e ritorno (`computeReturnItinerary`) risolvendo in parallelo gli orari effettivi dei mezzi urbani tramite `getStationTransitBoard()` (`optimalDeparture || departures[0]`). Confronta i minuti effettivi di lezione persi in ingresso o in uscita con la tolleranza configurata dall'utente (`maxEarlyLeaveMinutes`), dà priorità alla combinazione più veloce che risparmia il maggior tempo totale di viaggio (`savedTotalTripMinutes`) e mantiene sincronizzati i minuti effettivi anche sugli aggiornamenti live in `handleOptimalTransitResolved()`.
- **Banner e slider treni (`viaggio.tsx`)**: unificati i testi dei banner Smart (stato consigliato e stato attivo) con formato `Parti/Arrivi <durata> dopo/prima [alle HH:MM] (orario vs orario)` evidenziando in grassetto l'orario del treno attualmente selezionato, e convertiti automaticamente in ore e minuti (`formatDuration`) i guadagni `>= 60` minuti sia nei banner sia nei badge dello slider treni.

### Interfaccia Schermata Viaggio
- **Hero Card su due righe e pulizia header (`viaggio.tsx`)**: ristrutturati i dettagli della lezione nella Hero Card su due righe (posizione `Aula (Edificio)` sopra, stato/orario sotto con icona dedicata) coprendo tutti gli stati inclusi weekend, lezione terminata e lezioni in corso (in giallo con durata rimanente, anche per le lezioni escluse selezionate manualmente), senza troncamenti; rimossi il badge `+Xm ritardo` dalla Hero Card, il pulsante di aggiornamento dall'header in alto a destra e l'etichetta `da HH:MM` sulla timeline dei mezzi.
- **Wrap completo su tappe del viaggio (`viaggio.tsx`)**: corretti i vincoli flex in `stepContentCard`, `stepTitleRow`, `stepTitleText` e `durationBadgeContainer` così il titolo `Arrivo a lezione: <Materia>` va a capo su più righe senza troncarsi né sovrapporsi al badge della durata rimanente.

## 1.9.9

### Mezzi Urbani, Percorsi e Dettaglio Corsa
- **Direzionalità reale e linee circolari (`transitClosestStopHelper.ts`, `transitBoardService.ts`)**: sostituita in `fetchCloserCorridorItineraries()` la deduplicazione per nome fermata con deduplicazione per `stopId` e distanza fisica (`< 14m`) per distinguere le banchine sui due lati della carreggiata; introdotta la validazione geometrica e temporale congiunta su `/api/v5/trip` per escludere corse nel verso opposto o rami di ritorno delle linee circolari, e vincolata l'ottimizzazione fermate (`optimizeSingleLegStopsViaTrip`) allo stesso ramo direzionale. In `resolveVerifiedHeadsign()` introdotto `isSameStopEntity()` e il controllo dell'ordine di salita/discesa rispetto al capolinea di svolta (cache `studici_circular_turnaround_v2`), scartando in `getStationTransitBoard()` e `optimizeTransitStopForMinWalk()` le tratte che allontanano dalla destinazione o i micro-spostamenti interni alla stazione.
- **Tempi porta-a-porta, camminata dai binari e timeline mezzi (`TransitBoardCard.tsx`, `TransitDepartureModal.tsx`, `commuterOptimizer.ts`, `transitBoardService.ts`, `viaggio.tsx`)**: allineati orario di partenza personale (`busDepMins - walkBeforeMinutes`), durata porta-a-porta (`totalDoorToDoorMinutes`, cache `studici_itineraries_cache_v6`) e durata effettiva della corsa tra lista esterna e modale (`getDepartureTransitSpanMinutes()`, `multiLegJourney`). Abilitato in andata dalla stazione reale (`direction === 'to_campus'`, escluso GPS libero) il calcolo del tratto a piedi dai binari fino alla fermata di salita (minimo 2 minuti standard, 3 minuti sugli hub principali). Nella timeline di `viaggio.tsx` introdotti i raccordi tra tratti a piedi (`~HH:MM → ~HH:MM`) e corsa bus (`da HH:MM`), mantenendo sulla card `Mezzi` il solo chip del mezzo consigliato e rimuovendo il countdown `tra Xm` da `ULTIMA CORSA`.
- **Dettaglio mezzi multi-tratta (`TransitDepartureModal.tsx`, `transitBoardService.ts`)**: sulle corse con cambio vengono mostrate card dedicate per ciascuna tratta (`TRATTA X/Y` con affollamento per fascia oraria, direzione, fermate e orari); al cambio distingue automaticamente tra attesa alla stessa fermata (`<= 35m`, o `<= 60m` in superficie) e spostamento a piedi tra fermate diverse con percorso stradale dedicato, colore distinto sulla mappa (`Cambio a piedi`) e legenda unificata.

### Scioperi, Viabilità e Manifestazioni
- **Rilevamento scioperi TPL, Roma Mobilità e filtro semantico (`disruptionsService.ts`, `disruptions.ts`, `DisruptionsRegistryModal.tsx`)**: esteso il parsing RSS MIT agli scioperi `Plurisettoriale` e `Generale` che includono TPL o trasporto ferroviario passeggeri, separando le clausole e gli orari per modalità (`sciopero_treni` e `sciopero_tpl` sotto Viabilità). Integrati in tempo reale gli avvisi di Roma Mobilità (`romamobilita.it/wp-json/wp/v2/`), la deduplicazione multi-sindacato e cross-fonte (`deduplicateDisruptions()`, fonte consolidata `Roma Mobilità · MIT` con elenco sindacati nella card) e la valutazione tramite Gemini Flash Lite (`evaluateMitStrikesImpactWithGemini()` e `enrichEventsWithGemini()`) per escludere scioperi merci, appalti accessori non di circolazione, tratte fuori dal Lazio e cantieri estranei al corridoio universitario. Corretto il falso positivo `textToScan.includes('gra')` su parole comuni sostituendolo con `/\bg\.?r\.?a\.?\b/i`, aggiunto il riconoscimento delle linee ATAC del corridoio universitario (`71`, `163`, `310`, `492`, `495`, `545`, `649`) e migliorato `parseDisruptionSchedule()` su fasce di garanzia e scioperi TPL di 24 ore a cavallo tra due giorni.
- **Modale `Scioperi e manifestazioni` (`DisruptionsRegistryModal.tsx`, `viaggio.tsx`)**: introdotti il selettore `Giorno scelto` / `Tutti` in colore tema e un menu `Filtri` compatto per categoria (`Tutti`, `Treni`, `Viabilità`, `Manifestazioni`) e `Solo sul mio tragitto`, con persistenza delle scelte in `AsyncStorage` (`@studici_disruptions_modal_prefs_v1`). Ripristinate le sezioni ordinate per vicinanza temporale (con supporto agli scioperi multi-giorno `Dal GG/MM al GG/MM` e messa in evidenza degli avvisi attivi nel giorno scelto in modalità `Tutti`), descrizioni espandibili su richiesta e barra sintetica ad alto contrasto nella Hero Card di `viaggio.tsx` (palette ambra sui temi rosso/rosa).

### Viaggio, Orario e Navigazione
- **Hero Card in `Viaggio` (`viaggio.tsx`)**: ridisegnata la sezione della lezione target accorpando aula ed edificio (`Aula X (Edificio Y)`), unificando posizione e orario su una sola riga senza icona orologio e uniformando al colore tema lo stato di lezione terminata.
- **Avvio senza flash e cambio tab istantaneo (`_layout.tsx`, `StartupCheckScreen.tsx`, `scraper.ts`, `index.tsx`, `aule.tsx`, `settings.tsx`, `viaggio.tsx`)**: introdotta l'idratazione sincrona sul primo frame (`WarmCourseStartupSnapshot` in `scraper.ts` e getter RAM per lezioni manuali, presenze, esclusioni e note) per eliminare lo spinner iniziale all'ingresso in `Orario` e `Aule`; impostati `freezeOnBlur: false` e `detachInactiveScreens={false}` sui navigatori in `_layout.tsx` con pre-idratazione locale delle tab `Aule`, `Profilo` e `Viaggio` per eliminare i flash neri al cambio scheda.

### Prestazioni, Rete e Sincronizzazione
- **Cloud Sync e aggiornamenti (`cloudSync.ts`, `attendance.ts`, `manualEvents.ts`, `updateChecker.ts`, `scraper.ts`)**: ridotto il traffico di `cloudSync.ts` sostituendo il download completo del nodo JSON con il controllo ETag su `/updatedAt.json` (~13 B, `304 Not Modified`, polling ogni 10s), query mirate su `/devices.json` e `/dissociated.json` e soppressione dei push ridondanti quando il nodo remoto coincide già con il merge locale. In `updateChecker.ts` passato a `/releases/latest` con `ETag`/`If-None-Match`; in `scraper.ts` ridotto `COURSE_UPDATE_CHECK_COOLDOWN_MS` a 1 minuto con aggiornamento incrementale dei soli canali modificati e cache deterministica dei tab.
- **Routing, Transitous, Trenitalia e store locali (`transitRoadwayRouter.ts`, `transitClosestStopHelper.ts`, `transitBoardService.ts`, `trenitaliaApi.ts`, `drivingRouter.ts`, `disruptionsService.ts`, `appleCalendar.ts`, `strikeNotifications.ts`, `cloudFiles.ts`, `aiParser.ts`, `alarmSync.ts`)**: aggiunte cache persistenti e in-flight deduplication su percorsi Valhalla/OSRM (`@studici_roadway_static_cache_v1`), fermate Transitous (`@studici_transitous_stops_cache_v1`), ricerche stazioni/origini Trenitalia (`searchStationsLocal()`), header condizionali `ETag`/`Last-Modified` su `disruptionsService.ts` e richieste `polyline6` / `detailedTransfers=false`. Aggiunte cache in RAM per tutti gli store utente in `AsyncStorage`, coalesce single-slot su `strikeNotifications.ts`, diff per singolo giorno su `appleCalendar.ts`, trasferimenti paralleli su `cloudFiles.ts` e riduzione dei re-render su `viaggio.tsx`, `TransitDepartureModal.tsx`, `TransitBoardCard.tsx`, `TrainRouteProgress.tsx`, `PastAttendanceModal.tsx`, `NotesRegistryModal.tsx`, `CommuterConfigModal.tsx`, `OnboardingCourseSelector.tsx` e `settings.tsx`.

## 1.9.8

### Mezzi Urbani, Fermate Dinamiche e Dettaglio Corsa
- **Accesso stradale dinamico e fermate più vicine (`transitClosestStopHelper.ts`, `transitRoadwayRouter.ts`, `transitBoardService.ts`)**: introdotto `transitClosestStopHelper.ts` per agganciare dinamicamente edifici e campus all'accesso stradale esterno (`resolveEffectiveEndpointForRouting`), integrare le fermate pedonali più vicine tramite Transitous (`fetchCloserCorridorItineraries`), ottimizzare salita e discesa sulla singola corsa (`optimizeSingleLegStopsViaTrip`) e pre-risolvere i tratti a piedi reali (`resolveWalkLegMetrics`). Rimossi i tracciati statici, le fermate stimate e le deviazioni cantiere hardcoded su Tiburtina; quando si parte da uno hub di stazione (`isStopInsideStationHub`), le fermate interne allo hub partono senza camminata iniziale fittizia.
- **Raggiungibilità reale, zero minuti persi e `ULTIMA CORSA` (`transitBoardService.ts`, `TransitBoardCard.tsx`, `commuterOptimizer.ts`, `viaggio.tsx`)**: le corse proposte e consigliate tengono sempre conto della camminata reale fino alla fermata (`partenza - walkBeforeMinutes >= orarioMinimo`) in andata, ritorno e modalità live/GPS. Nel ritorno standard la finestra parte dalla fine della lezione senza far perdere minuti (3 corse compatte, espansione `+30 min` e lista completa); in uscita anticipata (Consiglio Smart o treno precedente), `findOptimalTransitDeparture` seleziona a ritroso dal treno (`preferLatestBeforeDeadline`) per ridurre al minimo i minuti di lezione persi. `ULTIMA CORSA` rispetta l'anticipo configurato (`arrivalBufferMinutes`), non precede mai la corsa consigliata e nella fascia più tarda utile privilegia arrivo più anticipato e durata totale porta-a-porta più breve.
- **Dettaglio corsa e sincronizzazione card mezzi (`TransitDepartureModal.tsx`, `TransitBoardCard.tsx`, `viaggio.tsx`, `commuterOptimizer.ts`)**: ristrutturato `TransitDepartureModal.tsx` unificando `IL TUO VIAGGIO` (barra proporzionale e timeline integrata senza linee nel vuoto quando non c'è camminata iniziale), dettagli della corsa con affollamento, menu nativo sulla mappa per aprire `Apple Mappe` o `Google Maps` e sezione `DEVIAZIONI ATTUALI` espandibile. Allineata la durata porta-a-porta tra lista mezzi e modale, e mantenuto il titolo della card mezzi sincronizzato con `Linee consigliate` ad ogni espansione o compressione.

### Viaggio, Treni e Consiglio Smart
- **Consiglio Smart in andata e tappe ritorno (`commuterOptimizer.ts`, `viaggio.tsx`, `CommuterConfigModal.tsx`, `commuter.ts`)**: esteso il consiglio smart anche all'andata (`smartOutboundRecommendation`) con banner comparativo e badge sullo slider treni. Aggiornata la tappa iniziale di rientro in `Termine lezione: <Materia>` (`<Aula> • <Edificio>`, icona scuola) calibrata sul solo tempo reale a piedi fino alla fermata e rimosso il badge dei minuti persi dalla card mezzi. Corretto il calcolo delle durate oltre mezzanotte (`elapsedMinutes`, `normalizeRelativeMinutes`, eliminando `0m` in Hero Card) e rimossa la tappa `Inizio Lezione` quando la lezione odierna è già conclusa.
- **Affidabilità GPS, refresh mezzi e selettore lezioni (`TransitBoardCard.tsx`, `transitBoardService.ts`, `viaggio.tsx`)**: disaccoppiato il reverse geocoding dalle chiavi di query/cache nel cambio `Stazione/Sede ↔ GPS`, protette le corse visibili in caso di timeout sul refresh manuale e corretta la persistenza dello stato visivo sul chip della lezione selezionata in `viaggio.tsx`.

### Calendario Apple, Scioperi e Cloud Sync
- **Calendario dedicato `StudICI - Scioperi` su iOS (`strikeNotifications.ts`, `appleCalendar.ts`, `cloudSync.ts`, `CommuterConfigModal.tsx`, `OnboardingCourseSelector.tsx`, `_layout.tsx`)**: migrati gli avvisi scioperi e manifestazioni su iOS da Apple Promemoria a eventi tutto il giorno nel calendario dedicato `StudICI - Scioperi` per i soli giorni di tratta realmente impattati (con pulizia automatica dei vecchi promemoria), avvisi nativi EventKit (`-7g` / `-1g` alle `09:00` e fallback odierno) e sincronizzazione bidirezionale di titolo, colore ed eliminazione esterna tra Apple Calendar e `cloudSync.ts`.
- **Preservazione modifiche esterne calendario e pulizia Orario (`appleCalendar.ts`, `cloudSync.ts`, `index.tsx`)**: impedita la sovrascrittura del colore personalizzato in `setCalendarTitle()`, serializzato `pullExternalAppleCalendarChanges()` prima delle sincronizzazioni calendario e cloud, rimosso l'aggiornamento forzato di `calendarConfig.updatedAt` e rimossi i banner sciopero dalle card della schermata `Orario` (`index.tsx`).

### Prestazioni, Cache e Avvio
- **Cache persistenti e riduzione chiamate di rete (`trenitaliaApi.ts`, `transitBoardService.ts`, `drivingRouter.ts`, `disruptionsService.ts`, `commuterOptimizer.ts`, `viaggio.tsx`)**: introdotta `refreshLiveTrenitaliaCache()` per preservare tabella ferroviaria GTFS (6h), binari programmati (24h) e origini treno su disco (`studici_train_origin_cache_v1`), eliminato il blocco di 10 chiamate `andamentoTreno` in `fetchLiveTrenitaliaTimetable()`, persistiti capolinea circolari (`studici_circular_turnaround_v1`), percorsi auto/geocoding (`studici_driving_route_cache_v1`), articoli Luceverde/Gemini (`@studici_luceverde_articles_cache_v1`) e itinerari (`studici_itineraries_cache_v5`).
- **Avvio istantaneo di `Viaggio` e transizioni senza flash (`viaggio.tsx`, `_layout.tsx`, `bottom-tabs.tsx`, `settings.tsx`, `app.json`)**: idratazione parallela da `AsyncStorage` all'apertura di `Viaggio` (configurazione, orario, eventi manuali, esclusioni e itinerari) eliminando il flash `"Nessuna lezione"`, sfondo uniforme `#0d0e12` su splash e navigatori (`lazy: false`, `freezeOnBlur: false`) senza flash neri al cambio tab e layout stabile su `settings.tsx`.

## 1.9.7

### Orari, Viaggio ed Esclusione Lezioni
- **Esclusione lezioni dal target, calendario e sveglie (`excludedLessons.ts`, `ExcludedLessonVisuals.tsx`, `CardContextMenu.tsx`, `index.tsx`, `viaggio.tsx`, `commuterOptimizer.ts`)**: aggiunta nel menu contestuale su pressione prolungata delle card lezione (ufficiali e manuali) la voce `Escludi lezione` / `Ripristina lezione`, aggiornando il suggerimento in Orari a `Tieni premuto per azioni`. Le lezioni escluse restano visibili in Orari e nel carosello di Viaggio con scurimento animato della card e barratura progressiva da sinistra a destra sul titolo (`AnimatedStrikethroughText` con `react-native-reanimated`), restando utilizzabili per presenze, note, consultazione aula e selezione manuale (`explicitClass`) in Viaggio. Il calcolo automatico di andata e ritorno (`computeCommuterItinerary`, `findDayLecture`, `resolveViaggioTargetContext`, `prefetchViaggioStartupData`) salta le lezioni escluse scegliendo la lezione attiva precedente per il ritorno standard, o i soli treni quando tutte le lezioni del giorno risultano escluse.
- **Integrazione con Calendario Apple, Sveglie e Cloud Sync (`appleCalendar.ts`, `alarmSync.ts`, `cloudSync.ts`)**: escluse le lezioni marcate dalla sincronizzazione di lezioni e relative corse treno (`syncScheduleToAppleCalendar`, `syncTrainsToAppleCalendar` con aggiornamento dei fingerprint) e dal calcolo delle sveglie settimanali (`computeWeeklyAlarmPlans`), con sincronizzazione cloud bidirezionale per-corso e gestione dei tombstone (`excludedLessons`, `excludedTombstones`, `allCoursesExcludedLessons`).

### Calendario Apple, Mappe e Avvisi
- **Sincronizzazione bidirezionale di nome e colore (`StudICIAlarmsModule.swift`, `modules/studici-alarms/src/index.ts`, `appleCalendar.ts`, `_layout.tsx`, `settings.tsx`)**: introdotti nel modulo nativo iOS `getFreshEventCalendars()` (nuova istanza `EKEventStore`, `refreshSourcesIfNecessary()` e conversione esplicita `CGColorSpace.sRGB`) e `updateEventCalendarMetadata()`, aggirando i limiti di `expo-calendar/legacy` su aggiornamenti parziali e colori Display P3. Rafforzati `normalizeCalendarHex` e `findManagedAppleCalendar`, protetto `_pullExternalChangesInternal` contro elenchi vuoti e attivato il riallineamento all'avvio e al ritorno in foreground.
- **Binario nel titolo treni e anteprima mappa Apple Maps (`StudICIAlarms.podspec`, `StudICIAlarmsModule.swift`, `appleCalendar.ts`)**: aggiunto il binario programmato/rilevato nel titolo degli eventi treno (`(Bin. ...)`) e collegati i framework `MapKit` e `Contacts` per risolvere le posizioni delle sedi e delle stazioni tramite `MKLocalSearchCompleter` (`MapSuggestionCompleter`), `MKLocalSearch` e fallback `CLGeocoder` / `CNMutablePostalAddress` con `EKStructuredLocation(mapItem:)`.
- **Impostazioni avvisi calendari (`settings.tsx`)**: unificata la gestione di `AVVISO LEZIONI` e `AVVISO NATIVO TRENI` nel componente `CalendarAlertSection` in stile elenco iOS raggruppato; rimossa l'icona orologio nella pillola centrale dello stepper `Anticipo personalizzato` con incremento e decremento fissi a scatti di `5` minuti.

### Cloud Sync e Comunicazioni
- **Canale predefinito ed etichetta per-corso (`cloudSync.ts`, `index.tsx`, `settings.tsx`, `OnboardingCourseSelector.tsx`)**: aggiunta la sincronizzazione cloud delle preferenze per singolo corso (`CourseTabPreference`, `defaultTabsByCourse`, `defaultTabLabel`) con codifica sicura delle chiavi URL per Firebase (`encodeSafeKeys` / `decodeSafeKeys`), salvataggio unificato tramite `saveCourseDefaultTabPreference` e ripristino automatico del canale salvato al cambio corso.
- **Etichetta tratte impattate (`DisruptionsRegistryModal.tsx`, `disruptionsService.ts`)**: semplificata l'etichetta dei disagi ferroviari che impattano la tratta in `Impatta la tua tratta`.

## 1.9.6

### Preferenze Treni e Calendario Apple
- **Preferenze giornaliere multi-direzione (`preferredTrains.ts`, `commuter.ts`, `commuterStorage.ts`, `trenitaliaApi.ts`, `commuterOptimizer.ts`, `CommuterConfigModal.tsx`, `viaggio.tsx`)**: le preferenze treno sono indicizzate a livello giornaliero (`${direction}_${dayIdx}_${HHMM}_${cleanTrainNumber}`) anziché per singola lezione, supportando più preferenze di andata e ritorno nella stessa giornata con deduplicazione automatica in lettura e scrittura (`deduplicatePreferredTrainsMap`) e serializzazione delle operazioni su `AsyncStorage` (`commuterStorageQueue`). Lo slider in `viaggio.tsx` e `PreferredTrainsScreen` condividono lo stato in tempo reale tra tutte le lezioni dello stesso giorno, mentre `findOptimalCommuterTrain` seleziona automaticamente la preferenza compatibile con la lezione attiva o con la giornata.
- **Sostituzione per direzione sul Calendario Apple (`appleCalendar.ts`)**: esteso il sync treni a tutti i 7 giorni della settimana (`0..6`) con valutazione indipendente di andata e ritorno; in assenza di preferenze salvate resta il treno automatico standard, mentre in presenza di una o più preferenze l'evento automatico di quella direzione viene sostituito dai soli eventi corrispondenti alle preferenze salvate (gestendo anche uscite anticipate ed eliminando residui tramite controllo sugli slot attesi e sweep sui calendari dedicati).

### Scioperi, Avvisi e Prima Configurazione
- **Promemoria scioperi e integrazione prima configurazione (`strikeNotifications.ts`, `commuter.ts`, `commuterStorage.ts`, `CommuterConfigModal.tsx`, `OnboardingCourseSelector.tsx`, `_layout.tsx`)**: su iOS gli avvisi automatici per gli scioperi che impattano la tratta sono creati nell'app Apple Promemoria (`Calendar.EntityTypes.REMINDER`) alle `12:00` con anticipi configurabili a `-7` giorni e `-1` giorno (`notify7DaysBefore`, `notify1DayBefore`), con fallback su notifiche locali su Android (`expo-notifications`). I relativi interruttori sono disponibili in `AVVISI SCIOPERI` sia nelle Impostazioni viaggio sia durante la prima configurazione dell'app in `OnboardingCourseSelector.tsx`, con sincronizzazione automatica all'avvio e al ritorno in foreground.
- **Segnalazioni in Hero Card e header (`viaggio.tsx`)**: aggiunti nella Hero Card (sia con itinerario attivo sia in stato vuoto) i box cliccabili ad alta visibilità per scioperi ferroviari, scioperi TPL e manifestazioni o blocchi stradali attivi nella fascia selezionata (`renderHeroDisruptionAlerts`). Il pulsante megafono nell'header diventa rosso con alone pulsante esclusivamente quando uno sciopero impatta giorno e fascia oraria selezionati.

### Prestazioni, Caricamento Parallelo e Prefetch
- **Caricamento parallelo e rendering sincronizzato (`viaggio.tsx`, `commuterOptimizer.ts`, `TransitBoardCard.tsx`, `transitBoardService.ts`, `disruptionsService.ts`)**: eliminato il caricamento sequenziale a cascata avviando in parallelo recupero orario, configurazione, lezioni manuali, disagi e tabellone mezzi urbani, con commit atomico unico prima della visualizzazione. `disruptionsService.ts` isola gli esiti per fonte tramite `Promise.allSettled` con cache in RAM, deduplicazione in-flight e timeout dedicati preservando i dati precedenti in caso di errore; i cambi di giorno, direzione o lezione applicano l'itinerario e i mezzi in un unico passaggio sincrono.
- **Prefetch all'avvio e letture batch (`StartupCheckScreen.tsx`, `_layout.tsx`, `commuterOptimizer.ts`, `scraper.ts`, `updateChecker.ts`, `index.tsx`, `aule.tsx`, `settings.tsx`)**: avviato in background senza bloccare lo splash il prefetch dei dati di `Viaggio` (`prefetchViaggioStartupData`, con invalidazione automatica dopo gli aggiornamenti dell'orario); introdotti cache TTL e timeout su `updateChecker.ts`, letture batch `AsyncStorage.multiGet` in `scraper.ts` e nelle schermate principali, e controllo non bloccante dei cambiamenti esterni in Apple Calendario in `settings.tsx`.

## 1.9.5

[Aggiornamento obbligatorio]

### Viaggio, Treni e Preferenze
- **Treni preferiti per giorno e lezione (`commuterStorage.ts`, `commuterOptimizer.ts`, `CommuterConfigModal.tsx`, `viaggio.tsx`)**: aggiunta la possibilità di contrassegnare un treno preferito specifico per direzione, giorno della settimana e fascia oraria della lezione (riconosciuto tramite orario di partenza programmato) dal pulsante `Preferenza` in `viaggio.tsx`. La preferenza sovrascrive il treno consigliato in app, nelle sveglie e nel Calendario Apple; la gestione completa con raggruppamento per giorno e materia ed eliminazione singola o totale è disponibile nella schermata `PreferredTrainsScreen` di `CommuterConfigModal.tsx`.
- **Suggerimento rientro anticipato (`commuterOptimizer.ts`, `CommuterConfigModal.tsx`, `viaggio.tsx`)**: introdotta in `computeReturnItinerary` la valutazione delle corse immediatamente precedenti alla fine dell'ultima lezione entro la soglia configurabile dall'utente (`Off`, `10m`, `15m`, `20m`), segnalando nello slider e in un banner comparativo i convogli che offrono un reale anticipo sull'arrivo al netto dei minuti persi e delle coincidenze urbane.
- **Disambiguazione convogli con numero duplicato (`trenitaliaApi.ts`, `viaggio.tsx`)**: `getTrainOriginCandidates` interroga tutte le corse attive esposte da `cercaNumeroTrenoTrenoAutocomplete` e `findOrderedRouteStopsInAndamento` valida la presenza delle stazioni di salita e discesa nell'ordine corretto prima di applicare `andamentoTreno` (`applyAndamentoToTrain`), indicizzando `andamentoMemoryCache` per origine anziché per solo numero treno ed evitando commistioni tra tratte diverse con lo stesso numero (es. `4731`).
- **Stato live, soste a monte e anticipi (`trenitaliaApi.ts`, `TrainRouteProgress.tsx`, `viaggio.tsx`)**: mantenuta la persistenza del ritardo e della durata in banchina per convogli fermi a monte oltre l'orario programmato di ripartenza (`elapsedMinutesPast`, `findActiveStoppedStop`); riconosciuto l'avanzamento anche quando ViaggiaTreno omette `partenzaReale` alle prime fermate (`findLastStopProgressIndex`); ristretta la previsione di arrivo in anticipo (orario verde) al solo tratto finale tra penultima stazione e fermata di discesa (`findPenultimateActiveStop`, `canPredictEarlyArrival`); eliminati i flash di stato al cambio rapido di treno tramite arricchimento sincrono da cache e riutilizzo delle finestre di `timetableCache` e `transitBoardMemoryCache`.
- **Copertura corse e card timeline (`trenitaliaApi.ts`, `viaggio.tsx`)**: estesa la copertura giornaliera GTFS in `fetchDynamicFullDayRailTimetable` rimuovendo la soglia restrittiva di 3,5 km dalla banchina; mantenuta sempre visibile al ritorno la tappa iniziale di uscita dall'aula con l'eventuale tempo di lezione perso; sostituita nelle card delle tappe la vecchia fascia "Apri in Google Maps" con un footer minimale dedicato; ridisegnate le card lezioni, lo slider treni/azioni e i selettori di configurazione in `CommuterConfigModal.tsx` e `OnboardingCourseSelector.tsx`.

### Calendario Apple e Sincronizzazione
- **Modalità unificata o separata e sync differenziale (`appleCalendar.ts`, `settings.tsx`)**: supportata la commutazione tra calendario treni unico (`StudICI - Treni`) e calendari separati (`StudICI - Treni andata` / `StudICI - Treni ritorno`) con eliminazione automatica da iOS del formato dismesso e inclusione automatica dei treni di ritorno. Risolte le duplicazioni su iOS tramite pulizia automatica dei calendari orfani, rimozione deduplicata a blocchi delle serie ricorrenti e aggiornamento differenziale slot per slot in `syncTrainsToAppleCalendar` e create-before-delete in `syncScheduleToAppleCalendar`.
- **Allineamento treni calendario, `Binario` e posizioni su mappa (`appleCalendar.ts`, `drivingRouter.ts`, `StudICIAlarmsModule.swift`)**: ancorati i calcoli di andata e ritorno alle fasce reali di inizio/fine lezione su dati programmati GTFS-first (`scheduledOnly` in `findOptimalCommuterTrain`), risolvendo la selezione di convogli troppo anticipati o alterati da ritardi live. Aggiunti il `Binario` programmato (`resolvePlannedTrainPlatform`), gli indirizzi postali reali delle stazioni (`resolveStationCalendarLocation`) e le coordinate `EKStructuredLocation` via `StudICIAlarmsModule` per l'anteprima mappa in Apple Calendar, alleggerendo il testo delle note evento.
- **Avvisi separati e sincronizzazione bidirezionale con iOS (`appleCalendar.ts`, `scraper.ts`, `settings.tsx`)**: distinti gli avvisi tra Lezioni (`train_departure`) e Treni (`home_departure`), con passaggio esplicito di `alarms: []` per l'opzione `"Nessuno"`. Introdotta la lettura di rinomine, cambi colore ed eliminazioni effettuate esternamente in Apple Calendario tramite ID nativo persistito, tonalità differenziate per i calendari treni derivate dal tema attivo, lettura cache-first dell'orario (`getCachedScheduleData`) e coda delle sincronizzazioni background. Disattivando lo switch di un calendario in `settings.tsx`, il relativo calendario viene rimosso immediatamente da iOS.

### Scioperi, Interfaccia e Avvio
- **Filtro orario scioperi ferroviari e viabilità (`disruptionsService.ts`, `DisruptionsRegistryModal.tsx`, `viaggio.tsx`)**: estrazione strutturata di fasce orarie, durate ed eventi multi-giorno e filtraggio sulla finestra reale del treno o della lezione selezionati, con avviso compatto su riga singola in `viaggio.tsx`.
- **Uniformità grafica e controlli iniziali (`theme.ts`, `NativeActionButton.tsx`, `TrainRouteProgress.tsx`, `StartupCheckScreen.tsx`, `updateChecker.ts`)**: unificati i raggi di arrotondamento su tutta l'app tramite `CARD_RADIUS` (`20`/`16`/`12`), rese coerenti le palette multi-tema per weekend e barra tratta treno (`routeContrast`), uniformati i pulsanti disattivati su tutti i temi, aggiornato il testo della verifica iniziale in `StartupCheckScreen.tsx` e marcata `1.9.5` in `KNOWN_BLOCKING_VERSIONS`.

## 1.9.4

### Viaggio e Treni
- **Recupero dinamico dell'intera giornata ferroviaria (`trenitaliaApi.ts`, `commuter.ts`)**: la selezione dei treni recupera dinamicamente la programmazione dell'intera giornata a partire dalle prime corse del mattino fino a tarda sera tramite l'integrazione con il piano GTFS di Transitous (MOTIS 2). È ora possibile scorrere all'indietro nel tempo selezionando i treni precedenti della giornata; i dati vengono fusi con lo stato in tempo reale di ViaggiaTreno per ritardi, binari effettivi e contrassegno dei convogli già partiti. Il meccanismo opera in modo generico per qualunque tratta ferroviaria con risoluzione automatica delle stazioni.
- **Correzione fuso orario nello slider treni (`trenitaliaApi.ts`)**: risolta la discrepanza tra l'orario mostrato sui chip dello slider e la card del treno (es. 08:40 vs 09:40) causata dal mancato supporto dei fusi orari da parte del motore JavaScript Hermes su iOS; la formattazione dei timestamp ISO applica ora l'offset astronomico ufficiale italiano (CET/CEST) in modo deterministico.

### Mappe e Mobilità Urbana
- **Eliminazione deviazioni a zig-zag e aggancio carreggiata (`transitRoadwayRouter.ts`, `transitBoardService.ts`)**: implementato un algoritmo multi-pass (`smoothOffRoadSpikes`, `pruneAnomalousLoopsAndSpikes`) per rilevare e appiattire le deviazioni laterali dei tracciati bus generate da fermate con coordinate GTFS collocate dentro cortili, stabili o lotti privati. Tutte le fermate intermedie e i capolinea vengono proiettati matematicamente sul marciapiede della carreggiata stradale (`snapCoordinateToPolyline`), eliminando le rientranze anomale dei percorsi.
- **Risoluzione percorsi pedonali e continuità di discesa (`TransitDepartureModal.tsx`, `transitBoardService.ts`)**: rimosse le sovrascritture statiche e i waypoint forzati; il percorso a piedi verso la destinazione (`walkAfterRouteCoords`) si aggancia con continuità esatta all'ultima fermata di sbarco anche nei viaggi con interscambio (`multiLegRoutes`), seguendo fedelmente la rete stradale pedonale senza tagli rettilinei sopra fabbricati né false inversioni a U.
- **Ottimizzazione dinamica della fermata di sbarco (`transitBoardService.ts`)**: la selezione della fermata più vicina alla destinazione valuta dinamicamente tutte le fermate GTFS della linea per minimizzare la camminata a piedi, sia nei tragitti di andata che di ritorno verso la stazione.

### Interfaccia e Navigazione
- **Refactoring selettore di partenza mezzi (`TransitBoardCard.tsx`)**: riprogettato il blocco di selezione partenza nella card dei mezzi urbani. L'etichetta "PARTENZA DA" è posizionata all'esterno su riga singola; la commutazione tra sede e GPS avviene tramite pillola compatta con icona bidirezionale (`swap-horizontal`), lasciando spazio completo all'indirizzo e alla denominazione del luogo senza troncamenti di testo.
- **Selettore modalità Mezzi / A piedi (`viaggio.tsx`)**: risolto il blocco nella commutazione del `SegmentedControl` tra modalità con i mezzi e percorso a piedi con aggiornamento istantaneo dell'interfaccia.
- **Modale comunicazioni e avvisi (`index.tsx`)**: sostituito l'accordion inline delle comunicazioni nella schermata Orari con un modale nativo a mezza altezza (`NativeSheetModal` con detent ~48%), richiamabile dalla nuova icona a campanello con supporto allo swipe verso il basso per la chiusura.

## 1.9.3

### Viaggio e Mobilità
- **Selezione dinamica del mezzo di trasporto più rapido (`transitBoardService.ts`, `viaggio.tsx`)**: il calcolo del mezzo ottimale nella tratta di collegamento urbano non seleziona più la partenza più tarda a ridosso del vincolo orario, ma individua dinamicamente la corsa che minimizza la durata complessiva del viaggio e garantisce l'arrivo anticipato a destinazione a parità di finestra utile (es. a parità di arrivo treno alle 08:39, una corsa alle 08:50 che impiega 10m con arrivo alle 09:00 prevale su una alle 08:47 da 16m con arrivo alle 09:03). A parità di arrivo, applica tie-break su vicinanza fermata a piedi, minor tempo a bordo e assenza di cambi.
- **Evidenziazione della corsa consigliata (`TransitBoardCard.tsx`)**: la corsa ottimale identificata è contrassegnata nella lista partenze da un riquadro dedicato con bordo in blu tenue (`schematicCardSuggested`) e viene garantita la sua presenza a schermo anche nella visualizzazione compressa a 3 elementi. La tappa del viaggio in `viaggio.tsx` aggiorna dinamicamente orario, durata e linea selezionata.

### Note e Promemoria
- **Risoluzione layout DatePicker su iOS (`NoteEditModal.tsx`)**: corretto il difetto di overflow del controllo nativo compatto `DateTimePicker` che debordava oltre il margine destro della card con troncamento della data e blocco degli eventi di tocco (`hitTest`). Introdotto il contenitore `pickerTextColumn` con `flexShrink: 1` e larghezza fissa di sicurezza a 120pt, ripristinando la corretta reattività al tocco del calendario nativo Apple.
- **Riorganizzazione associazione note giornaliere (`NoteEditModal.tsx`, `ContextNotesListModal.tsx`)**: eliminata la duplicazione del giorno della settimana nelle annotazioni giornaliere; la data estesa compare esclusivamente nel titolo della card, accompagnata dai metadati contestuali (*Intera giornata* e badge *Oggi*/*Domani*).

### Schermata Orari e Menu Contestuale
- **Icona circolare aggiunta nota (`index.tsx`)**: rimosso il pulsante allungato con testo `+ Nota` nelle card delle lezioni prive di annotazioni, sostituendolo con l'icona circolare compatta `create-outline` (`lectureNoteCircleBadge`) coerente con il badge delle lezioni con note già salvate.
- **Pulizia menu a comparsa (`CardContextMenu.tsx`)**: rimossa la voce ridondante *Promemoria* dal menu a comparsa della card lezione, riservandolo alla marcatura delle presenze e alla gestione degli eventi manuali.
- **Verifica iniziale all'avvio (`StartupCheckScreen.tsx`)**: aggiornato il testo informativo della schermata di verifica iniziale in *Verifico aggiornamento orario*.

### Modal Presenze Passate
- **Uniformazione pill e rimozione testi ridondanti (`PastAttendanceModal.tsx`)**: sostituita l'icona chevron della pill *-1 giorno* con `calendar-outline`, allineandola graficamente alle pill adiacenti. Rimossa la stringa di testo della data estesa posizionata sotto i selettori dell'intervallo date in quanto ridondante.

## 1.9.2

[Aggiornamento obbligatorio]

### Note e Promemoria
- **Gestione note di contesto e registro (`NoteEditModal.tsx`, `ContextNotesListModal.tsx`, `NotesRegistryModal.tsx`, `notesStorage.ts`)**: introdotto il sistema di annotazioni collegate sia a specifiche lezioni sia a intere giornate, con supporto a titoli, testi e marcatura completato/da fare.
- **Integrazione esclusiva con Promemoria di iOS (`notesStorage.ts`, `NoteEditModal.tsx`)**: i promemoria delle note si integrano con l'app di sistema Promemoria di Apple (`EKReminder`) tramite EventKit, con selezione della data libera via `DateTimePicker` nativo compatto e preset temporali calibrati (`-15m`, `-30m`, `-1h`, `-2h`, `-4h`, `-12h`, `-1g`, orario personalizzato). Rimosso l'uso delle notifiche push locali per evitare errori di permessi (`UNErrorDomain 1`).
- **Registro unificato e sincronizzazione Cloud (`NotesRegistryModal.tsx`, `cloudSync.ts`, `settings.tsx`)**: il registro consultabile dalla sezione *Documenti salvati* del Profilo consente la ricerca istantanea, il filtraggio per categoria e la gestione delle note. Note e promemoria vengono inclusi nella sincronizzazione automatica bidirezionale tra dispositivi master e slave via Firebase con gestione dei tombstone di cancellazione.
- **Disaccoppiamento gesture swipe ed eliminazione (`SwipeToDeleteRow.tsx`)**: le righe delle note supportano lo scorrimento orizzontale per l'eliminazione diretta senza attivare involontariamente il tocco per l'apertura del modale di modifica.

### Orari e Navigazione Settimanale
- **Slider dei giorni esteso a 7 giorni (`index.tsx`, `ManualEventModal.tsx`, `YearChannelSelector.tsx`, `theme.ts`)**: lo slider della settimana include sabato e domenica con badge dedicato, permettendo la visualizzazione e l'aggiunta di lezioni manuali anche nei fine settimana.
- **Tracciamento continuo dello swipe (`index.tsx`, `viaggio.tsx`)**: la schermata segue il trascinamento orizzontale dell'utente in tempo reale (`pageDragAnim`) con rimbalzo elastico sui margini della settimana e transizione a molla morbida tra i giorni.
- **Uniformità layout per display ampi (`theme.ts`, `YearChannelSelector.tsx`, `aule.tsx`, `index.tsx`)**: introdotto il vincolo `MAX_CONTENT_WIDTH = 600` per allineare la larghezza massima dei selettori e delle card tra le sezioni Orari, Aule e Viaggio su tablet e schermi larghi.

### Sveglie Pendolari iOS 26
- **Modulo nativo StudICIAlarms (`StudICIAlarmsModule.swift`, `alarmSync.ts`, `commuterOptimizer.ts`)**: per dispositivi con iOS 26+ è implementato il supporto nativo ad `AlarmKit` (`AlarmManager.shared.schedule`) con fallback su EventKit. L'app programma automaticamente le sveglie di sistema settimanali calcolate sull'orario del treno ideale della prima lezione del giorno, aggiornandole silenziosamente in background all'avvio dell'app o alla variazione dell'orario accademico.

### Aule e Mappe
- **Condivisione aula con posizione geografica (`ClassroomModal.tsx`)**: la condivisione rapida dell'aula include il deep link nativo di Apple Maps con coordinate GPS e denominazione della sede per la navigazione diretta.

### Interfaccia e Sincronizzazione
- **Pannello sincronizzazione e ripristino (`settings.tsx`)**: uniformata l'icona del pulsante di sincronizzazione Cloud con quella del Calendario Apple (`sync-outline`). Semplificato il dialogo di conferma per il ripristino totale dell'applicazione.
- **Allineamento sfondi modali (`theme.ts`, `NoteEditModal.tsx`, `settings.tsx`)**: uniformato il colore di sfondo di tutti i modali applicativi a `UNIFORM_MODAL_BG` (`#0d0e12`).

## 1.9.1

### Sincronizzazione e Ripristino Applicazione
- **Ripristino totale dell'applicazione (`settings.tsx`, `cloudSync.ts`, `manualEvents.ts`)**: la funzione di ripristino esegue la dissociazione automatica da eventuali gruppi di sincronizzazione (notificando il master se slave o dissociando gli slave collegati se master), elimina il vecchio codice e il relativo documento remoto da Firebase, cancella file di backup locali e allarmi nativi, e azzera completamente lo storage locale (presenze di ogni corso, lezioni manuali, orari e impostazioni).
- **Resilienza sincronizzazione per dispositivi slave (`cloudSync.ts`)**: se il documento master remoto non è più presente sul cloud (a seguito di ripristino o eliminazione da parte del master), i dispositivi slave rilevano immediatamente la rimozione nel ciclo di controllo in background e tornano allo stato autonomo senza rimanere bloccati o tentare di ricreare dati sul vecchio codice.

## 1.9.0

### Orari e Lezioni Personalizzate
- **Aggiunta di lezioni manuali (`manualEvents.ts`, `ManualEventModal.tsx`, `index.tsx`)**: è ora possibile inserire lezioni personalizzate direttamente dalla schermata Orari indicando materia, docente, aula, giorno e orario, scegliendo se ripeterle per tutto il semestre, fino a una data specifica o solo per una singola giornata.
- **Integrazione completa (`pdfExport.ts`, `appleCalendar.ts`, `cloudSync.ts`, `subjectColors.ts`)**: le lezioni aggiunte manualmente ricevono colori dedicati distinti da quelli delle materie ufficiali, possono essere segnate tra le presenze e vengono incluse nell'esportazione PDF, nel calendario Apple e nella sincronizzazione Cloud tra dispositivi.
- **Isolamento dati per corso e canale (`attendance.ts`, `manualEvents.ts`, `settings.tsx`)**: presenze, lezioni manuali e canale predefinito vengono mantenuti separati per ciascun corso di laurea e anno/canale. Il passaggio tra corsi già scaricati in precedenza avviene ora istantaneamente dalla cache locale.

### Presenze
- **Recupero presenze passate (`PastAttendanceModal.tsx`, `attendance.ts`)**: dal pulsante `+` nella schermata Presenze è possibile registrare o rimuovere presenze relative a date passate, sia per un singolo giorno sia per un intero intervallo di date con selezione rapida in blocco (`batchSetAttendance`).
- **Rimozione con swipe e sincronizzazione in tempo reale (`SwipeToDeleteRow.tsx`, `index.tsx`, `settings.tsx`)**: le presenze e le lezioni manuali si possono eliminare scorrendo la riga verso sinistra; le modifiche si aggiornano immediatamente tra la schermata Orari e il riepilogo nel Profilo. Il registro include ora un margine inferiore dedicato per garantire la piena visibilità e reattività al tocco del pulsante *Azzera il registro* anche con elenchi lunghi.

### Viaggio e Sincronizzazione
- **Consultazione completa dei treni della giornata (`trenitaliaApi.ts`, `commuterOptimizer.ts`, `viaggio.tsx`)**: rimosso il limite che tagliava i convogli precedenti nello slider; è ora possibile scorrere tutte le corse della giornata, incluse quelle già passate, mantenendo coerenti gli orari dei mezzi urbani e impedendo il calcolo di partenze da casa nel passato.
- **Stato dei treni e soste in banchina (`trenitaliaApi.ts`, `viaggio.tsx`)**: separata l'indicazione del treno fermo in stazione dal ritardo accumulato e dai minuti effettivi di sosta al binario; i treni non ancora partiti dall'origine vengono mostrati come *Non partito* anziché *In orario*, e risolta la race condition cambiando rapidamente giorno nella barra settimanale.
- **Pannello Sincronizzazione e Avvio (`settings.tsx`, `cloudSync.ts`, `OnboardingCourseSelector.tsx`)**: aggiunto nell'header il pulsante rapido per copiare il codice dispositivo e corretto il campo codice affinché il collegamento parta solo premendo il tasto *Collega*. Risolto inoltre l'errore 400 di salvataggio cloud su Firebase causato dai caratteri speciali nei percorsi URL dei corsi durante il collegamento iniziale.

## 1.8.9

### Animazioni & Transizioni Fluide
- **Transizione da Giorno a Giorno (Sezione Orari e Sezione Viaggio)**:
  - Creata un'animazione di transizione direzionale identica per entrambe le schermate: scorrimento orizzontale morbido (`translateX: ±16 → 0`) e dissolvenza (`opacity: 0.25 → 1`) con curva cubica a 220ms guidata su thread nativo a 60/120fps.
  - Spostandosi in avanti (es. da Lunedì a Martedì), il contenuto scivola con naturalezza da destra; tornando indietro, da sinistra.
- **Animazione a Scorrimento dello Slider Settimanale (Sezione Viaggio)**:
  - Eliminato il passaggio netto dell'evidenziatore del giorno: introdotta una capsula attiva fluttuante a molla (`Animated.spring` con fisica Apple, `damping: 24`, `stiffness: 280`) che scorre fluidamente sotto le etichette dei giorni da una posizione all'altra quando viene toccato un giorno.
  - La capsula si adatta istantaneamente alla larghezza e posizione esatta misurata del segmento, con transizione cromatica coerente (Rosso Sapienza nei feriali, ambra caldo nel weekend).

### Sezione Viaggio & Selettore Giorni Settimanali
- **Design Ultra-Pulito Apple Liquid Glass**:
  - **Eliminazione Toolbar Superflue**: rimossa la riga superiore di pulsanti e badge che appesantiva visivamente l'header creando troppi livelli sovrapposti.
  - **Barra Segmentata Liquid Glass a 7 Pillole**: i 7 giorni (`LUN`, `MAR`, `MER`, `GIO`, `VEN`, `SAB`, `DOM`) sono racchiusi in un'unica elegante barra di vetro scuro satinato (`rgba(255,255,255,0.05)` con raggio 16px e bordo 1px `0.09`).
  - **Separatore Elegante Feriale / Weekend**: introdotta una sottile linea verticale tra Venerdì e Sabato per distinguere intuitivamente i giorni accademici da quelli del fine settimana.
  - **Glow Sapienza & Micro-Dot Oggi**: l'elemento selezionato si illumina in rosso Sapienza (`theme.bg` / `theme.primary`) con glow sfumato e dot dedicato per la giornata odierna.
  - **Contesto e Tasto "Torna a Oggi" Integrati nella Sezione**: il nome completo del giorno e l'eventuale tasto rapido `[↩ Torna a oggi]` sono ora integrati con naturalezza nell'intestazione della sezione lezioni, liberando completamente l'header.
- **Modalità Programmata per Giorni Precedenti e Successivi**:
  - Quando si consulta un giorno diverso da quello odierno (giorni precedenti o successivi), la sezione Viaggio mostra l'orario ufficiale programmato pulito (`departureTimePlanned` e `arrivalTimePlanned`).
  - Rimossi i calcoli di ritardo live e i controlli sull'ora attuale di oggi per i giorni non odierni, evitando orari barrati o sfasati di ore.
  - La pill di stato mostra chiaramente **"Programmato"** con icona calendario e binario previsto da tabellone.

### Icona dell'App
- **Sfondo Rosso Sapienza & Colonna Verticale Bianca Risaltata**:
  - Ripristinato lo sfondo dell'icona in Rosso Sapienza (`#822433` -> `#4c0519`) con profondità radiale.
  - La colonna verticale centrale ("I") è ora in bianco puro brillante (`#ffffff`, spessore 7.5) perfettamente nitida e visibile.
  - Spirale multi-tono argentata con accenti caldi e cuspide di Sant'Ivo in oro brillante (`#fbbf24`), perfettamente centrata a livello sub-pixel.

### Interfaccia Utente & Uniformazione Sfondi
- **Uniformazione Sfondo Schermate e Modali**:
  - Sfondo dark profondo calibrato `#0d0e12` (tramite costanti `UNIFORM_SCREEN_BG` e `UNIFORM_MODAL_BG`) esteso su tutte le schermate dell'app, inclusa la schermata Viaggio, le schermate di configurazione e personalizzazione corso, e tutti i modali per un'esperienza visiva coerente.
- **Configurazione Viaggio & Onboarding**:
  - Layout unificato tra schermata di avvio e modale viaggio: pill rapide (5, 10, 15, 20 min) per anticipo in aula e margine di sicurezza con icona orologio.
  - Selettore di precisione (+/-) centrato sotto la riga dei pulsanti rapidi con icona orologio integrata nel badge centrale.
  - Aumentato lo spazio inferiore nel modale configurazione viaggio per evitare tagli visivi sui pulsanti rapidi.
  - Pulsante Callstack nativo Liquid Glass "Configura più tardi" affiancato al tasto Salva nella schermata di avvio.
  - Tasto "Salva" nel modale Specifiche riposizionato nella barra superiore nativa iOS (`headerRight`).
  - Corretta la navigazione nativa con `usePreventRemove` per prevenire rimozioni dello stack desincronizzate.

### Profilo & Colori Materie
- **Colori Materie Deterministici**:
  - Algoritmo di hashing deterministico del nome materia per garantire che ogni materia mantenga esattamente lo stesso colore ad ogni avvio dell'app.
- **Badge Accademici Glowing**:
  - Badge glowing per Tipologia di Corso (Laurea Triennale/Magistrale) e pill della Classe di Laurea (es. L-9R) con colori e ombreggiature coordinati al tema.

### Interfaccia & Modali iOS
- **Schermata di Avvio & Verifica Orari**:
  - Logo statico pulito senza animazioni invasive.
  - Nuovo loader Dynamic Island in stile Liquid Glass con capsula fluttuante, feedback di stato real-time e transizioni morbide iOS.
- **Pulsanti Nativi Callstack Liquid Glass**:
  - Implementazione dei pulsanti nativi in basso ("Salva" e "Configura") con `@callstack/liquid-glass` per le build native iOS (IPA), mantenendo pieno supporto su iOS pre-26 e fallback fluido su Expo Go.
- **Profilo & Ricerca Corsi**:
  - Colore del testo dei pulsanti di sincronizzazione nel Profilo impostato su bianco per massimo contrasto.
  - Searchbar di scelta corso riposizionata in alto nella schermata per immediata accessibilità.
  - Schermata di configurazione/sincronizzazione all'avvio uniformata al tema dell'app.
  - Aumentato il padding inferiore nel modale Impostazioni Viaggio per raggiungere comodamente i pulsanti buffer minuti.

### Sincronizzazione Cloud & Dispositivi
- **Ripristino Dispositivo**:
  - Alla reimpostazione dell'app, il dispositivo viene dissociato da tutti gli altri, il vecchio documento cloud viene rimosso da Firebase e viene generato un nuovo codice univoco garantito.
- **Ereditarietà Immediata Orari e Lezioni**:
  - Al primo collegamento tra due dispositivi, il nuovo dispositivo eredita istantaneamente la cache completa degli orari e delle aule già calcolata dal master senza dover riscaricare nulla da rete.
- **Gestione Popup Pulita**:
  - Rimossi i popup di successo per l'associazione dispositivi e per la copia del codice, mostrati esclusivamente in caso di errore.

### Parsing Orari & Dati
- **Colori Materie Settimanali**:
  - Assegnazione deterministica del colore a ogni materia, mantenendolo identico e fisso per tutti i giorni della settimana.
- **Fix Estrazione Nomi Professori**:
  - Risolto il bug che su iPad causava l'errata interpretazione di stringhe come "di calcolo numerico" come nome del docente, con guardrail e istruzioni Gemini per mantenere intatto il titolo della materia.

## 1.8.8

### Viaggio Pendolare & Traffico

- **Integrazione del ritardo traffico nell'itinerario e nelle tappe**:
  - L'orario di partenza da casa e la durata stimata della tratta in auto tengono conto del ritardo dovuto a traffico, viabilità o rallentamenti indicato nelle impostazioni del viaggio.
  - La tappa del viaggio in auto riporta la durata complessiva effettiva e l'eventuale indicazione dei minuti di traffico previsti.

### Interfaccia e Sincronizzazione Cloud

- **Nuova scheda di Sincronizzazione Cloud**:
  - Box unificato con codice dispositivo compatto, switch rapido per la sincronizzazione automatica e pulsanti affiancati con stile glow coerente al tema attivo.
- **Pulsanti di ritorno nei modali**:
  - Sostituita la classica "X" con un pulsante circolare `<` (chevron) in alto a sinistra in stile nativo iOS.
- **Rifiniture grafiche nel Profilo**:
  - Titoli delle sezioni con peso del testo bilanciato (`500`) per una gerarchia visiva più pulita.
  - Divisori interni centrati orizzontalmente ed eliminato lo spazio vuoto in eccesso a fondo pagina.
- **Esportazione PDF**:
  - Risolto il problema che causava la ripetizione della parola "Aula" nei dettagli delle lezioni esportate.

## 1.8.7

> **[Aggiornamento Obbligatorio / Bloccante]**
> Questa versione introduce il controllo cumulativo sulle release intermedie saltate e il nuovo posizionamento della schermata di blocco ottimizzato per iPhone con Dynamic Island.

### Sistema di Aggiornamento Cumulativo & Dynamic Island

- **Ereditarietà degli Aggiornamenti Bloccanti Saltati (`updateChecker.ts`)**:
  - Se viene rilasciato un aggiornamento bloccante seguito da uno o più aggiornamenti non bloccanti, e l'utente non ha ancora installato l'aggiornamento bloccante intermedio, l'ultimo aggiornamento disponibile viene ora automaticamente riconosciuto e applicato come **bloccante obbligatorio** (`isMajor: true`).
  - L'app analizza l'intera cronologia delle release GitHub comprese tra la versione installata (`currentVersion`) e l'ultima versione rilasciata (`latestVersion`).
- **Layout Schermata di Blocco Ottimizzato per Dynamic Island (`index.tsx`)**:
  - Abbassati gli elementi superiori della schermata di aggiornamento obbligatorio con spaziatura sicura dedicata alla **Dynamic Island** di iPhone e applicato l'effetto bagliore neon dinamico anche alla pill `AGGIORNAMENTO BLOCCANTE`.

## 1.8.6

### Monitoraggio Treni Live & Partenza Stimata

- **Badge "Fermo a [Stazione]" Basato sulla Partenza Stimata (`trenitaliaApi.ts`, `viaggio.tsx`)**:
  - Il **ritardo** (`+X min` e orario barrato) segue sempre fedelmente l'orario di partenza **programmato** (`departureTimePlanned`).
  - La **partenza stimata** (`stoppedStationEstimatedDep`) viene calcolata tenendo conto del ritardo accumulato e dell'arrivo reale al binario sommato al tempo minimo tecnico di sosta in banchina (`partenza_teorica - arrivo_teorico`, min 1 minuto).
  - Il badge **"Fermo a [Stazione]"** compare ora esclusivamente quando l'orario attuale supera la **partenza stimata** e il treno non è ancora ripartito.

### Stile Pill & Bagliore Neon nella Configurazione Corso e Canale

- **Effetto Glow sulle Pill di Configurazione (`DefaultTabPicker.tsx`, `OnboardingCourseSelector.tsx`, `CourseDownloadView.tsx`, `settings.tsx`)**:
  - Esteso l'effetto bagliore neon dinamico (`shadowColor: theme.primary`, `backgroundColor: theme.bg`, `borderColor: theme.primary`) alle pillole di selezione di **Anno di Corso**, **Canale / Suddivisione**, **Modalità di Avvio** e badge dei corsi, sia durante il **primo avvio** che cambiando corso/canale dal **Profilo**.

## 1.8.5

> **[Aggiornamento Obbligatorio / Bloccante]**
> Questa versione introduce la nuova architettura parallela e multi-modello per il download e la normalizzazione AI degli orari e richiede l'aggiornamento dell'applicazione per continuare.

### Performance & Motore AI Gemini Ultra-Veloce

- **Elaborazione Parallela Completa dei Canali (`scraper.ts`)**:
  - Sostituito il ciclo sequenziale sui canali del corso con l'elaborazione parallela simultanea di tutti i tab e l'esecuzione concorrente di `parseScheduleCells` e `parseHeaderWithGemini` all'interno di ciascun canale, mantenendo intatta al 100% la struttura di scraping, pulizia celle invisibili e risoluzione aule.
- **Load-Balancing Multi-Modello & Zero Errori Gemini (`aiParser.ts`)**:
  - Introdotto un pool bilanciato di modelli Flash-Lite/Flash (`gemini-3.1-flash-lite`, `gemini-3.5-flash-lite`, `gemini-2.5-flash`) con semaforo di concorrenza e failover istantaneo (`80ms`), eliminando colli di bottiglia ed errori `429` / `503`.
  - Suddivisione automatica delle celle non in cache in micro-batch paralleli da 12 celle per dimezzare i token di output generati per singola richiesta e ridurre drasticamente la latenza.
- **Deduplicazione In-Flight & Lettura/Scrittura Batch (`multiGet` / `multiSet`)**:
  - Aggiunte mappe di deduplicazione sincronizzate (`inFlightCellPromises`, `inFlightHeaderPromises`) e cache in RAM a `0ms`: le intestazioni e le celle condivise tra canali diversi dello stesso corso vengono analizzate una sola volta.
  - Sostituite le letture sequenziali `AsyncStorage.getItem` con letture e scritture batch (`multiGet` / `multiSet`).

## 1.8.4

> **[Aggiornamento Obbligatorio / Bloccante]**
> Questa versione introduce la schermata bloccante fissa, il nuovo sistema cromatico dinamico e richiede l'aggiornamento dell'applicazione per continuare.

### Personalizzazione & Temi Dinamici

- **Pillole e Bagliori Neon 100% Coordinati al Tema Attivo**:
  - Risolto il problema per cui i colori interni e i bagliori neon delle pillole (giorni della settimana in Orario, selettori di Anno e Canale, capsule dei giorni in Viaggio) rimanevano vincolati al rosso anche impostando un tema cromatico differente.
  - Sfondo semitrasparente (`theme.bg`), bordo (`theme.primary`) ed effetto bagliore neon (`shadowColor: theme.primary`) si aggiornano ora istantaneamente in base al tema scelto (Rosso Sapienza, Blu Notte, Verde Smeraldo, Viola Reale o Arancio Caldo).
  - Anche il badge **Weekend** e la pillola del fine settimana ora adottano i colori e il bagliore dell'accento cromatico del tema (`theme.accent` / `theme.light` / `theme.subtle`).

### Monitoraggio Viaggio & Trasparenza Dati

- **Etichetta "Fonte: Trenitalia" nella Hero Card**:
  - Sostituita la dicitura "Dati Trenitalia" con **"Fonte: Trenitalia"** nella hero card della vista Viaggio.
  - L'intero badge (punto di stato, testo, bordo e sfondo trasparente) riflette ora con precisione il tema cromatico dell'applicazione anziché rimanere con colori fissi.

### Gestione Aggiornamenti & Modal Bloccante

- **Schermata Fissa Senza Scroll & Nuova Visualizzazione Compatta**:
  - Eliminato il popup alert "Aggiornamento Obbligatorio" in favore della sola schermata modale a tutto schermo.
  - Rimossa la sezione di anteprima delle note per evitare qualsiasi scorrimento: la schermata è ora completamente statica e fissa.
  - Aggiunta la data di rilascio, il riferimento commit/tag e il pulsante per consultare il Changelog completo su GitHub.
  - Rinominato il pulsante di download principale in "Aggiorna".

## 1.8.3

### Interfaccia Utente & Design System Sapienza

- **Glow Neon Rosso e Stile Pillole Coordinato**:
  - Esteso l'effetto neon glow rosso Sapienza (`SAPIENZA_RED`) ai selettori dei giorni della settimana nella vista Orario e ai selettori di anno e canale (`YearChannelSelector`).
  - Uniformata la struttura delle pillole attive con bordino rosso e interno semitrasparente (`rgba(130, 36, 51, 0.40)`), garantendo coerenza estetica tra le schermate Orario e Viaggio.
- **Interfaccia Orario Più Pulita**:
  - Rimosso il box "Itinerario Pendolari" dalla vista dell'orario giornaliero, rendendo l'elenco lezioni più lineare e focalizzato.

### Gestione Aggiornamenti

- **Sistema di Notifica Differenziato (Major vs Minor/Fix)**:
  - Introdotta la classificazione automatica degli aggiornamenti in **Major** (breaking / obbligatori) e **Minor / Fix** (facoltativi).
  - **Major Update Bloccante**: in presenza di una nuova release contrassegnata come major, l'app presenta un **modal nativo iOS a schermo intero bloccante** (con sfocatura dinamica `BlurView`, visualizzazione delle note di rilascio e unico pulsante "Aggiorna Ora su GitHub"), impedendo l'uso di versioni obsolete non compatibili.
  - Per patch e fix minori rimane attivo il consueto avviso con opzione di posticipare ("Più tardi").

## 1.8.2

### Risoluzioni & Precisione Monitoraggio Ferroviario

- **Doppio Badge di Stato per Treni Fermi in Ritardo**:
  - Quando un convoglio è fermo in stazione e accumula ritardo sulla partenza prevista, vengono ora mostrati entrambi i badge chiaramente separati:
    1. Il badge di sosta in stazione con il tempo effettivo in banchina (es. `Fermo a Orte (da 2m)`).
    2. Il nuovo badge dedicato al ritardo di partenza (es. `+10 min` in giallo/arancione o rosso se superiore a 5 minuti).
- **Risolto Binario 0 & Visualizzazione Binario di Partenza Corretto**:
  - Corretto il parsing dei binari di ViaggiaTreno: il codice `0` restituito da Trenitalia per binari non ancora assegnati non viene più scambiato per un numero di binario reale ("Binario 0").
  - Nel box "BINARIO" della card di viaggio viene ora estratto e visualizzato il binario effettivo/programmato della **stazione di partenza del pendolare** (es. Binario 3 a Orte per RV 4155), anziché il binario della stazione di arrivo.
- **Correzione Evidenziazione Orario di Arrivo in Orario o in Anticipo**:
  - Risolto il bug per cui l'orario di arrivo a destinazione (es. 17:46) veniva colorato in giallo/arancione anche quando il convoglio viaggiava in perfetto orario o in anticipo.
  - L'evidenziazione in giallo e l'orario programmato barrato scattano unicamente se l'orario effettivo di arrivo è posteriore a quello previsto (`orario_effettivo > orario_programmato`).

## 1.8.1

### Risoluzioni & Precisione Monitoraggio Ferroviario

- **Timer Treno Fermo in Stazione Basato sul Tempo Effettivo in Banchina**:
  - Il badge `Fermo a [Stazione]` ora indica esattamente da quanti minuti il convoglio è effettivamente fermo al binario (es. `Fermo a Orte (da 2m)`), calcolato rispetto al momento di arrivo reale (`arrivoReale`) comunicato dai sensori di banchina di Trenitalia.
  - Risolto il conteggio fittizio che mostrava il ritardo cumulativo della corsa anziché il tempo effettivo di sosta del treno alla stazione di partenza o intermedia.
  - L'eventuale ritardo di partenza continua a essere calcolato con precisione sull'orario di partenza effettivo e programmato.

### Esperienza Utente & Notifiche Aggiornamenti

- **Popup Aggiornamento Automatico con Link Diretto a GitHub Releases**:
  - Quando è disponibile una nuova versione su GitHub, all'avvio dell'app compare un avviso chiaro che indirizza direttamente alla pagina di rilascio GitHub (`/releases/latest`) con il file `.ipa` pronto al download.
  - Chi ha già configurato la sorgente in SideStore o AltStore continuerà ad aggiornare automaticamente dall'elenco app con un solo tap.
  - Semplificata la scheda Impostazioni: rimosse le sezioni manuali non necessarie per SideStore e LiveContainer, mantenendo una gestione degli aggiornamenti pulita e lineare.

## 1.8.0

### Risoluzioni & Precisione Monitoraggio Ferroviario

- **Gestione Corretta Treni Fermi in Stazione Prima vs Dopo l'Orario Previsto**:
  - Risolto il problema per cui un treno già giunto alla stazione di partenza prima dell'orario (es. RV 4153 arrivato a Orte alle 12:13 con partenza programmata alle 12:16) appariva erroneamente colorato in giallo con badge "Fermo a Orte".
  - Fintanto che l'orario attuale è precedente o uguale a quello programmato di partenza (`now <= orario_partenza`), il treno fermo al binario è classificato come **perfettamente in orario** (testo orario regolare, badge verde "In orario", nessun testo barrato e chip alternativi senza stato "Fermo").
  - L'evidenziazione in giallo/arancione, l'orario programmato barrato sotto e il badge "Fermo a [Stazione] (+X min)" scattano **esclusivamente se l'orario di partenza programmato è stato superato** e il convoglio si trova ancora fermo al binario, calcolando minuto per minuto il ritardo nascente.

## 1.7.9

### Risoluzioni & Precisione Monitoraggio Ferroviario

- **Tracciamento Reale Stazione di Partenza vs Arrivo**:
  - Risolto il problema per cui nei viaggi di andata comparivano treni "passati" o con orari riferiti alla stazione di arrivo (Roma Tiburtina) invece di quella di partenza effettiva (es. Orte).
  - Eliminato completamente il recupero cieco di convogli dal tabellone arrivi: ora qualsiasi treno regionale mostrato viene verificato con certezza assoluta (tramite orario di linea, origine corsa o analisi del percorso `andamentoTreno`).
  - Convogli di altre direttrici (es. FL1 da Fiumicino, FL2 da Tivoli, FL3 da Viterbo) che arrivano a Roma Tiburtina senza fermare a Orte o alla stazione scelta non vengono mai più inseriti erroneamente tra i treni dell'itinerario.
- **Supporto Universale per Qualsiasi Tratta Configurata**:
  - La verifica di fermata, ordine delle tappe (`progressivo_partenza < progressivo_arrivo`), orario programmato ed effettivo di passaggio e stato "Già passato" si applica ora in modo dinamico a **qualunque coppia di stazioni** scelta dall'utente nelle Impostazioni.
  - Orario effettivo e ritardo alla partenza sono calcolati direttamente sulla banchina della stazione di partenza del pendolare, mentre il ritardo cumulativo verso la destinazione viene evidenziato in giallo/arancione solo sull'orario di arrivo.
- **Finestra Alternativi Pulita**:
  - Nei chip rapidi di selezione treno viene mostrato al massimo 1 treno passato precedente a quello selezionato, evitando liste sature di treni storici a fine giornata.

## 1.7.8

### Novità & Funzionalità

- **Notifiche Aggiornamenti GitHub In-App**:
  - Implementato modulo di verifica automatica delle release GitHub (`updateChecker.ts`).
  - Quando è disponibile una nuova release su GitHub superiore alla versione installata, viene mostrato un banner nativo ad alto risalto nella schermata principale dell'orario con l'avviso e il tasto `UPDATE`.
  - Toccando il banner o la sezione Impostazioni si apre un ActionSheet iOS completo con scorciatoie di installazione rapida.
- **Integrazione SideStore, AltStore & LiveContainer**:
  - Creata la sorgente repository ufficiale per SideStore e AltStore (`apps.json`), che consente di aggiungere la repo con un solo tap tramite lo schema URL `sidestore://source?url=...` o `altstore://source?url=...` per aggiornamenti automatici senza computer.
  - Aggiunto supporto per installazione diretta con LiveContainer tramite URL scheme `livecontainer://install?url=...`.
  - Nella schermata Impostazioni è ora presente la sezione dedicata **"AGGIORNAMENTI & SIDELOADING"** con controllo manuale release, aggiunta sorgente SideStore e installazione con LiveContainer in un tocco.
- **Ripristino Badge Minutaggio Tappe Viaggio**:
  - Ripristinato e garantito il badge del minutaggio di percorrenza in alto a destra su tutte le card delle tappe del viaggio (`formatDuration(durationMinutes)`), offrendo sempre a colpo d'occhio la durata di ogni singolo step (treno, auto, mezzi, attese).

## 1.7.7

### Novità & Rifiniture UI / UX

- **Card Tappe Viaggio Semplificate & Pulite**:
  - **Treno e Arrivo Destinazione**: rimosse le etichette con minutaggio e le note ridondanti; le card mostrano con massima chiarezza unicamente il titolo e il sottotitolo grigio descrittivo della tratta.
  - **Icona Traguardo**: sostituita l'icona del tocco accademico (`school`) con l'icona della destinazione raggiunta (`flag`) sia nella hero card che nel nodo di arrivo della timeline.
  - **Card Mezzi Urbani & Pullman**:
    - Titolo dinamico calcolato in base all'aula target e alla stazione (`transitSolution.lineName`).
    - Rimosso il minutaggio dalla card e dal sottotitolo per un look minimale.
    - Il pulsante d'azione diventa **"Cerca mezzi su Google Maps"**.
    - Toccando la card o il banner si apre un **ActionSheet nativo iOS** (con fallback Alert su Android) che consente di scegliere se avviare la ricerca **"Dalla posizione attuale (GPS)"** oppure direttamente **"Dalla Stazione di [Nome]"** / sede prestabilita.
- **Riformattazione Universale delle Durate**:
  - Introdotto `formatDuration`: qualsiasi durata temporale (es. `260m`) viene convertita automaticamente nel formato ore e minuti (es. `4h 20m`), sia nella hero card che nelle tappe di viaggio.
- **Armonizzazione Colori e Bagliore Neon 360° nel Selettore Giorni**:
  - Allineati i colori delle capsule del selettore giorni ai pill della schermata Orario (`#1c1c1e` con bordo `#2c2c2e` a riposo, `rgba(130, 36, 51, 0.45)` con bordo primario `#822433` e testo bianco quando attivo).
  - Risolto il ritaglio del bagliore neon: aumentato il padding verticale e sbloccato l'overflow dello scroll con ombra simmetrica (`shadowOffset: { width: 0, height: 0 }`), diffondendo l'effetto bagliore in tutte le direzioni senza tagli netti.
  - Rimosso il testo data esteso sotto il selettore andata/ritorno, preservando elegantemente il badge `Weekend` e il tasto `Oggi`.
- **Layout Box Lezioni Uniformato**:
  - Rimossa l'indentazione eccessiva del box lezioni/fine settimana per pareggiare perfettamente la larghezza di tutte le card della schermata Viaggio, garantendo il wrapping del testo per prevenire qualsiasi fuoriuscita dallo schermo.
- **Eliminazione Footer Riassuntivo Ridondante**:
  - Rimosso il box riepilogativo in fondo alla schermata per snellire la navigazione.

## 1.7.6

### Novità & UI / UX

- **Nuovo Selettore Giorni a Nastro Orizzontale in Stile iOS (Capsule Ribbon)**:
  - Rimosse le frecce laterali rigide che causavano l'overflow dello schermo con 7 giorni attivi.
  - Introdotto un carousel orizzontale a capsule fluide ispirato al design nativo di **Apple Calendar & Apple Fitness**:
    - Ogni giorno è una capsula verticale (`LUN`, `MAR`, `MER`, `GIO`, `VEN`, `SAB`, `DOM`) che include sia l'abbreviazione del giorno che il **numero effettivo del giorno del mese** (`12`, `13`, `14`...).
    - **Sottotitolo dinamico data**: sopra il nastro viene mostrata la data completa in italiano (es. `Oggi • Sabato, 17 Ottobre` o `Domenica, 18 Ottobre`) con badge contestuale per il `Weekend`.
    - **Tasto rapido "Oggi"**: toccando qualsiasi altro giorno della settimana appare un tasto in vetro satinato per ritornare istantaneamente alla giornata odierna in un tocco.
    - **Centraggio automatico e feedback visivo**: scorrimento fluido con decelerazione rapida; la capsula selezionata viene automaticamente portata al centro dello schermo con illuminazione ad accento Sapienza Red e ombra sfumata iOS.

## 1.7.5

### Novità & Miglioramenti

- **Supporto Orari Treni nel Fine Settimana (Sabato & Domenica)**:
  - Esteso il selettore dei giorni nella schermata Viaggio per includere l'intera settimana: `LUN`, `MAR`, `MER`, `GIO`, `VEN`, `SAB`, `DOM`.
  - **Modalità Stazione-Stazione senza lezioni**: nel fine settimana i viaggi non vengono forzatamente agganciati alle lezioni universitarie (non previste), ma calcolano e monitorano direttamente le partenze e gli arrivi tra le stazioni di riferimento del pendolare (es. Orte <-> Roma Tiburtina/Termini).
  - La card delle lezioni mostra chiaramente `FINE SETTIMANA • Monitoraggio treni stazione-stazione` senza falsi messaggi di errore o card vuote, ancorando la ricerca treni all'orario attuale se consultata nel weekend o all'orario diurno per i giorni a venire.
- **Recupero Universale dei Treni in Arrivo**:
  - Implementata la scansione universale di tutti i treni regionali (`REG` / `RV`) presenti nella mappa degli arrivi della stazione di destinazione, garantendo che qualsiasi treno non ancora presente nelle partenze istantanee venga rintracciato e monitorato live su tutta la linea pendolare.

## 1.7.4

### Correzioni & Miglioramenti

- **Tracciamento Treni Serali (es. RV 4161) & Risoluzione Fine Giornata**:
  - **Aggiunta del treno serale RV 4161 (23:00 Orte -> 23:34 Tiburtina -> 23:48 Termini)** alla tabella ufficiale programmata e supporto per il codice stazione di Roma Tiburtina (`S08217`) nella procedura di recupero arrivi.
  - **Tracciamento continuativo fino all'arrivo**: i treni appena arrivati o in transito restano visibili e tracciabili nella schermata Viaggio fino a 60 minuti dopo l'arrivo (evitando la sparizione immediata al momento del tocco banchina).
  - **Gestione fine giornata**: a fine servizio, quando non vi sono più corse in partenza per la giornata, l'app mostra solo gli ultimi 2-3 treni serali passati con indicatore `(Passato)`, senza ricaricare erroneamente i treni del mattino dalle 05:00 né mostrarli come non partiti.
  - **Risolto falso ritardo di 1 min**: corretta l'anomalia di arrotondamento di Trenitalia quando l'orario effettivo di partenza coincide al minuto con quello programmato (es. partenza alle 23:00 con 30s registrata da ViaggiaTreno come +1m), azzerando il ritardo locale per treni effettivamente in orario.

## 1.7.3

### Correzioni & Miglioramenti

- **Separazione Ritardo alla Partenza vs Ritardo all'Arrivo per Treni Già Passati**:
  - Risolto il caso in cui un treno già passato dalla stazione del pendolare (es. partito in orario alle 23:00 da Orte) si vedeva erroneamente applicare il ritardo accumulato a valle lungo la linea (es. tra Orte e Roma) anche all'orario di partenza:
    - **Orario di partenza effettivo preservato**: l'orario di partenza riflette fedelmente il passaggio reale registrato alla propria stazione (es. `23:00`). Se il treno è partito in orario, l'orario di partenza rimane pulito nel colore di default del tema e senza orario barrato, perché il passaggio è avvenuto come previsto.
    - **Ritardo a valle applicato solo all'arrivo**: l'eventuale ritardo maturato successivamente dal convoglio in corsa viene riflesso esclusivamente sull'orario di arrivo a destinazione (evidenziato in arancione, con l'orario di arrivo programmato barrato `prog. HH:mm`).
    - Introdotto il campo `departureDelayAtStation` per distinguere con precisione il ritardo al momento dello stacco da banchina rispetto al ritardo globale della corsa.

## 1.7.2

### Correzioni & Miglioramenti

- **Orario Programmato Barrato per Treni Fermi & Propagazione Ritardo Tratta**:
  - Risolta l'assenza dell'orario programmato barrato quando un treno è fermo al binario o accumula ritardo lungo il tragitto:
    - **Treno fermo a monte (es. a Terni in direzione Orte)**: il ritardo maturato nella sosta prolungata viene ora propagato istantaneamente sia alla partenza prevista nella stazione del pendolare (es. Orte) che all'arrivo alla destinazione finale. L'orario effettivo stimato appare evidenziato in arancione e sotto viene sempre mostrato l'orario programmato barrato (`prog. HH:mm`).
    - **Treno fermo alla propria stazione di salita (es. a Orte o Tiburtina)**: quando il convoglio è al binario in attesa di partire oltre l'orario previsto ("non si sa quando parte"), il ritardo viene monitorato dinamicamente minuto per minuto; l'orario programmato viene barrato e sostituito dalla stima in tempo reale con badge `Fermo a [Stazione] (+Xm)`.
    - Sincronizzazione automatica degli orari effettivi (`departureTimeActual` e `arrivalTimeActual`) con il ritardo live in tutto il motore orari pendolare.

## 1.7.1

### Novità & Correzioni

- **Gestione Treni Fermi in Stazione ("Fermo a [Stazione]")**:
  - Risolto il caso in cui un treno fermo al binario in una stazione intermedia (es. Roma Tiburtina) veniva erroneamente etichettato come `Già passato` solo perché l'orario programmato di partenza era trascorso:
    - Se il convoglio è arrivato alla stazione ma non è ancora partito (`inStazione: true` e nessuna partenza reale registrata), lo stato mostra esplicitamente `Fermo a [Nome Stazione]` (es. `Fermo a Roma Tiburtina (+6m)`).
    - Il ritardo alla partenza viene calcolato dinamicamente minuto per minuto rispetto all'orario effettivo di sosta al binario.
    - Il treno rimane correttamente contrassegnato come prendibile nell'algoritmo di viaggio, evitando che la selezione salti prematuramente al treno successivo mentre il viaggiatore è a bordo o in banchina.
    - Nelle chips dei treni alternativi appare l'indicatore `(Fermo)` con icona dedicata.
  - Arricchimento in tempo reale con i dati di rilevamento delle fermate di ViaggiaTreno (`andamentoTreno`), permettendo di identificare con esattezza le soste prolungate su tutte le stazioni della linea.

## 1.7.0

### Correzioni & Miglioramenti

- **Recupero Treni Già Passati in Viaggio (Es. RV 4153)**:
  - Risolta la scomparsa dei treni già partiti dalla propria stazione di riferimento (es. Orte) ma non ancora giunti al capolinea di destinazione (es. Roma Termini). ViaggiaTreno rimuove i treni dall'endpoint `/partenze` poco dopo la partenza; ora il sistema effettua un pass di riconciliazione con l'endpoint `/arrivi` della stazione di destinazione.
  - I treni in transito vengono mantenuti in elenco con lo stato `Già passato` (o `Già passato (+Xm)` in caso di ritardo), consentendo di consultarli premendo "Treno prima" o selezionando la chip con l'etichetta `(Passato)` fino all'effettivo arrivo a termine corsa.
  - L'algoritmo di raccomandazione continua a suggerire in automatico il prossimo treno utile prendibile.

## 1.6.14

### Novità & Miglioramenti

- **Header Viaggio Semplificato**: rimosso il pallino verde e la dicitura `• Auto 60s` sotto il titolo "Viaggio", mostrando un'etichetta pulita e minimale `Aggiornato HH:mm:ss`.
- **Impostazioni Pendolare**: eliminato l'esempio restrittivo `(es. da Amelia a Orte FS)` nella descrizione della sezione tragitto in auto.
- **Pulsante GitHub nel Profilo**: introdotto a fondo pagina nella schermata Profilo un pulsante circolare con icona di GitHub (`logo-github`) per accedere con un tocco al repository del progetto.

## 1.6.13

### Correzioni & Miglioramenti

- **Risoluzione Logica Treni Passanti ("Già passato" solo a passaggio avvenuto)**:
  - Corretta la logica di transito per i treni con origine remota (es. convogli provenienti da Ancona o Perugia diretti a Roma via Orte): il treno non viene più etichettato come già partito non appena lascia la stazione di origine.
  - Finché il convoglio è in viaggio e non ha ancora raggiunto la stazione di imbarco del pendolare (es. Orte), lo stato riporta fedelmente la marcia in avvicinamento (`+Xm ritardo`, `Anticipo (Xm)` o `In orario`) e il treno rimane correttamente valutato e selezionabile dall'algoritmo.
  - Sostituita la dicitura `Già partito` con `Già passato` (es. `Già passato` o `Già passato (+Xm)`), che scatta esclusivamente dopo che il treno ha realmente superato l'orario effettivo di transito per la stazione del pendolare.
  - Aggiornata l'etichetta nelle chips dei treni alternativi in `(Passato)`.

## 1.6.12

### Correzioni & Miglioramenti

- **Risoluzione Nomi Stazione di Origine Remota (No Codici S0...)**:
  - Risolto il problema per cui l'origine dei treni passanti mostrava il codice tecnico ViaggiaTreno (es. _S07004_ anziché _Perugia_).
  - L'origine corsa ora estrae prioritariamente il nome testuale certificato da ViaggiaTreno (`arr.origine` dall'elenco arrivi della tratta, contenente il nome della stazione in lettere, es. _Perugia_, _Ancona_, _Foligno_).
  - Espanso il dizionario delle stazioni regionali con tutti i codici delle direttrici Orte-Roma, Orte-Falconara/Ancona, Orte-Terontola/Firenze e Roma-Pescara/Napoli.
  - Implementato un filtro di sanitizzazione per bloccare categoricamente la visualizzazione di codici raw tipo `S0...`.
- **Uniformazione Icona Badge Origine Corsa**:
  - Uniformata l'icona del badge permanente "Origine corsa" all'icona a freccia di navigazione (`navigate-outline`), mantenendo la differenziazione cromatica (ciano per la propria stazione di partenza, ardesia per stazioni remote).

## 1.6.11

### Novità & Miglioramenti

- **Rework e Standardizzazione Completa dei Badge Treno**:
  - Unificato lo stato dei treni futuri e non avviati sotto l'etichetta `Non partito` con icona a orologio (`time-outline`), rimuovendo i vecchi testi frammentati `Programmato` e `Non ancora partito`.
  - Pulizia del badge `Già partito`: rimosso l'orario tra parentesi per mostrare in modo essenziale e pulito `Già partito` (se in orario) o `Già partito (+Xm)` (se in ritardo).
  - Badge anticipo semplificato: omessa la dicitura superflua `In orario • ` a favore del formato sintetico `Anticipo (Xm)`.
  - Badge in orario pulito: convertito `In viaggio • In orario` in `In orario`.
  - Badge partenza origine ritardata: per i treni fermi alla stazione di inizio corsa oltre l'orario previsto viene ora visualizzato `Non partito (+Xm)`.
- **Badge Permanente "Origine corsa • NOME STAZIONE"**:
  - Introdotto un nuovo badge permanente nella card del treno che specifica sempre la stazione di partenza del convoglio (es. _Origine corsa • Orte_, _Origine corsa • Ancona_).
  - Differenziazione cromatica dinamica: tonalità ciano/sky con icona bandiera se la stazione di origine coincide con la stazione di riferimento del pendolare, oppure tonalità ardesia/neutra per convogli passanti provenienti da altra origine remota.

## 1.6.10

### Correzioni

- **Risoluzione Anomalia Orari e Ritardo Treni Partiti dall'Origine**: corretto il parsing dei dati di partenza di ViaggiaTreno (`compOrarioPartenzaZeroEffettivo`, timestamp `partenzaTreno` e array `compInStazionePartenza`). Eliminato il falso calcolo incrementale `now - orarioProgrammato` che sovrascriveva il ritardo reale certificato da Trenitalia (+29m) con un ritardo fittizio (+43m) sui treni già partiti dall'origine.
- **Dicitura e Badge "In stazione" Ristretti ai Soli Casi Reali**: la dicitura `In stazione a ...` viene ora applicata esclusivamente ai convogli effettivamente non partiti (`nonPartito === true`) che attendono ancora al binario oltre l'orario programmato. Per tutti i treni partiti, l'app visualizza l'orario effettivo di partenza (es. `18:06`), il badge `Già partito` con il ritardo autentico e non altera gli orari delle tappe.

## 1.6.9

### Correzioni

- **Card Prossima Partenza con Lezione Reale**: rimosso il testo segnaposto generico "Lezioni di oggi" quando le lezioni della giornata sono terminate; la hero card visualizza ora con precisione il nome della lezione selezionata (es. _GEOMETRIA_) accompagnata dalla dicitura `Terminata • Treni da adesso`.
- **Visibilità Treni Precedenti Ancora in Viaggio**: ampliata la finestra di campionamento delle partenze (-90 min) e perfezionato il filtro N.D. per non scartare i convogli già transitati dalla stazione di origine ma tuttora in viaggio verso Roma; i treni precedenti restano consultabili e selezionabili tra i "treni prima" finché non giungono a destinazione.
- **Cambio Treno Immediato**: introdotto listener di sincronizzazione dello stato di selezione convoglio e lezione (`useEffect`), garantendo il ricalcolo istantaneo del viaggio sia da pulsanti "Treno prima / dopo" che dai chip numerati.
- **Robustezza Router Urbano**: protette le funzioni di mapping aula/campus da parametri indefiniti, azzerando possibili eccezioni a runtime sul cambio giorno.

## 1.6.8

### Correzioni

- **Cambio Treno Funzionante**: risolto il conflitto nella selezione dei treni alternativi sia da pulsanti "Treno prima" / "Treno dopo" che da chip numerati; aggiunto re-render immediato dell'itinerario a ogni cambio convoglio.
- **Treni Già Partiti ma Ancora in Viaggio**: mantenuti nell'elenco dei treni disponibili e selezionabili i convogli che hanno già lasciato la stazione del pendolare ma non sono ancora giunti a destinazione (contrassegnati con badge `Partito`), mentre il target consigliato automatico punta sempre con precisione sul primo treno ideale ancora prendibile.

## 1.6.7

### Correzioni

- **Connessione Trenitalia / ViaggiaTreno su IPA iOS Standalone**: configurata la direttiva `NSAppTransportSecurity` in `Info.plist` con `NSAllowsArbitraryLoads` ed eccezione di dominio per `viaggiatreno.it`, sbloccando le chiamate API di ViaggiaTreno bloccate in precedenza dalla sicurezza iOS nelle build native.
- **Ottimizzazione chiamate ViaggiaTreno**: richiesta diretta all'endpoint HTTP nativo per azzerare il redirect 301, dimezzare la latenza (~150ms) e garantire fallback automatico su HTTPS con header client standard.
- **Resilienza Orari Notturni e Cambio Giorni**: fallback elegante a corse giornaliere concluse a tarda sera e pulizia immediata dello stato itinerario quando si cambia giorno della settimana.

## 1.6.1

### Novità

- **Esportazione PDF dell'orario a calendario**: il file si chiama ora `Orario.pdf` e la griglia è organizzata per fasce orarie (righe) e giorni (colonne); ogni lezione (materia, docente, aula, senza emoji) occupa la fascia oraria corretta e le lezioni sovrapposte vengono affiancate. Rimossa la numerazione delle pagine.
- **Impostazioni Pendolare**: rimosso il pulsante _Ricalcola_, il tempo di guida si aggiorna sempre in automatico.

### Correzioni

- **Colore Tema (iOS nativo)**: la riga occupa tutta la larghezza con nome del tema e freccia allineati a destra (anche su iPad); il menu mostra un pallino con il colore del tema al posto delle emoji.
- **Card del treno in Viaggio**: rimosso il collegamento a ViaggiaTreno.
- **Orari**: il sottotitolo del banner Itinerario Pendolare è ora "Calcola tempi di trasporto".

## 1.6.0 (Major Update)

### Novità

- **Sincronizzazione Istantanea Profilo e Canale (Zero Latenza al Cambio Tab e Avvio)**:
  - Eliminato qualsiasi tempo di attesa o blocco di rete all'apertura del tab Profilo: corso di laurea, classe, canale predefinito, registro presenze, statistiche e parametri cloud vengono caricati immediatamente dalla cache locale (`AsyncStorage`) a latenza zero.
  - Le operazioni di rete (aggiornamento dispositivi accoppiati, lista completa dei corsi e sync cloud) avvengono in background in modo silente, senza bloccare l'interfaccia né ritardare l'avvio della schermata orari.
- **Riorganizzazione Visiva delle Card nella Sezione Viaggio**:
  - **Card delle Tappe**: sfondo grigio pulito e minimale (`#1c1c1e`), preservando fedelmente tutti i colori, avvisi ed evidenziazioni dei box traffico e rallentamenti stradali.
  - **Card del Treno Regionale (con "Treno prima" e "Treno dopo")**: sfondo grigio scuro (`#1c1c1e`) con bordo rifinito a tema (colore primario / rosso Sapienza con spessore 1.5).
  - **Hero Card Principale ("Parti alle...")**: mantiene lo sfondo sfumato a tema per massimo risalto dell'orario di partenza consigliato.
- **Integrazione App Trenitalia e Collegamento Diretto al Monitoraggio Treno**:
  - Dalla scheda principale del treno regionale (dove si trova il selettore per "Treno prima" e "Treno dopo"), un tocco apre direttamente l'applicazione ufficiale **Trenitalia** (`trenitalia://`) oppure reindirizza alla pagina ufficiale di monitoraggio e andamento treno di Trenitalia (`Infomobilita.html#gestisci-viaggio`), con il numero del convoglio copiato automaticamente negli appunti.
  - Rimossa l'interazione ridondante dalla card della tappa treno nella timeline, lasciando il controllo centralizzato nella card principale del treno.
- **Pulizia Card Mezzi e Tratte**:
  - Rimossa la dicitura _"Orari in tempo reale e fermate"_ dal banner di navigazione dei mezzi pubblici Google Maps.
  - Rimosso il sottotitolo ridondante _"Tocca per aprire la navigazione con orario impostato"_ dalle tratte in auto di andata e ritorno, lasciando una visualizzazione pulita con _"Naviga su Google Maps"_.
- **Personalizzazione Colore Tema dell'App nel Profilo (Compatto e Nativo)**:
  - Nuova riga **Colore Tema** elegante e non ingombrante nel tab Profilo:
    - Su **.IPA (iOS Standalone / Nativo)**: un tocco apre il menu a discesa nativo Apple (`UIMenu` / `MenuView`) con elenco dei temi e spunta su quello attivo, integrato al 100% con il design di sistema iOS.
    - Su **Expo Go / non-IPA**: la riga è compatta e al tocco si espande dinamicamente rivelando la griglia delle palette colori, richiudibile con un secondo tocco.
  - 7 palette curate: _Rosso Sapienza_ (`#822433`), _Blu Notte_ (`#1d4ed8`), _Verde Smeraldo_ (`#059669`), _Viola Reale_ (`#7c3aed`), _Arancio Caldo_ (`#d97706`), _Rosa Rubino_ (`#be185d`), _Ciano Oceano_ (`#0284c7`).
  - Memorizzazione persistente su memoria locale (`AsyncStorage`).
- **Coordinamento Cromatico Completo dei Giorni della Settimana**:
  - **Pill dei Giorni in Orari (`Home`)**: le pill dei giorni (`LUN`, `MAR`, `MER`, `GIO`, `VEN`) e i relativi indicatori/puntini di presenza ora recepiscono istantaneamente lo sfondo e i bordi del colore tema attivo.
  - **Pill dei Giorni in Viaggio**: formattazione uniforme e coerente con la schermata orari, con etichette in maiuscolo (`LUN` - `VEN`) e sincronizzazione dei colori attivi.
- **Armonizzazione Cromatica delle Card e degli Sfondi in Sezione Viaggio**:
  - Estesi i bordi dinamici (`theme.border`) e gli sfondi sfumati (`theme.cardTint`, `theme.subtle`) a tutta la schermata Viaggio: Hero Card principale, target lezione, Card del treno regionale, box del binario, card interattive delle tappe del viaggio (treno e navigazione mappe) e box di riepilogo finale.
  - Sfondo e bordi a tema (`theme.subtle`, `theme.border`) per i pulsanti di cambio treno **"Treno prima"** e **"Treno dopo"**.
  - Nome dell'aula e icona della lezione selezionata nel carosello delle lezioni del giorno coordinati con il tema (`theme.light`).
- **Coordinamento Cromatico Sezione Aule e Badge Luoghi**:
  - **Pill Aula nelle Card Orari (Home)**: la pillola dell'aula (`roomBadge`) che apre la scheda dell'aula ora adotta lo sfondo (`theme.cardTint`), il bordo (`theme.border`) e l'accento cromatico del tema per testo e icone.
  - **Badge Luoghi delle Aule (Sezione Aule)**: l'icona circolare del luogo/posizione (`iconCircle`), il badge del campus universitario (`campusBadge`), il bordo delle card aula e il contatore insegnamenti aggiuntivi (`subBadgeMore`) riflettono fedelmente il tema.
  - **Modal Aula (`ClassroomModal`)**: icone del libro nei tag degli _"Insegnamenti in quest'aula"_, badge campus, indicatore mappa e icona dell'indirizzo allineati al tema attivo.
- **Uniformità Cromatica nelle Impostazioni Pendolare e nella Home**:
  - Eliminata qualsiasi traccia di colore azzurrino/ciano (`#38bdf8`) residuo: il modal delle **Impostazioni Pendolare** (`CommuterConfigModal`), il banner rapido pendolare in Home e la schermata Viaggio riflettono con precisione assoluta il colore tema scelto.
  - Tasti "Salva", pulsanti "Ricalcola", box di stima stradale, indicatori di ricerca stazioni e icone sono ora 100% coordinati con la cromia dell'app.
- **Ottimizzatore Viaggio Pendolare (Nuova Scheda "Viaggio")**: sistema intelligente e moderno per calcolare e ottimizzare il tragitto quotidiano degli studenti pendolari della Sapienza:
  - **Risoluzione Aula e Orario Reale del Corso**: risolto il problema di fallback generico ("Aula 1 Sede Ariosto"); l'app estrae l'aula reale, l'edificio esatto (es. RM025 Tiburtina, RM031 S. Pietro in Vincoli, RM018 Castro Laurenziano, ecc.) e gli orari ufficiali direttamente dall'orario Google Sheet del canale selezionato.
  - **Selettore Intelligente e Manuale delle Lezioni**:
    - Mostra tutte le lezioni del giorno con materia, orario e aula esatta.
    - Selezione intelligente: se la mattina si è rimasti a casa (es. lezioni 09:00-12:00) e ci si sposta per una lezione pomeridiana (es. ore 13:00), l'app seleziona automaticamente la prossima lezione futura!
    - L'utente può toccare qualsiasi lezione della giornata per ricalcolare istantaneamente l'intero viaggio per quella specifica lezione.
  - **Treni Regionali con Orari Ufficiali Trenitalia al Minuto e Ricerca Dinamica**:
    - **Integrazione Dinamica ViaggiaTreno API**: ricerca in tempo reale dei treni regionali effettivi (partenze e arrivi incrociati per numero treno) per qualunque giorno e fascia oraria selezionata (oggi, domani, giorni successivi), eliminando tabelle statiche disallineate.
    - **Numeri Treno e Orari Perfetti**: orari e numeri corrispondono esattamente a quelli ufficiali Trenitalia (es. REG 4151 delle 06:34 con arrivo a Tiburtina alle 07:14, REG 4521 delle 07:00 con arrivo alle 07:33, REG 4256 delle 07:20 con arrivo alle 07:59, ecc.).
    - **Esclusione Treni Non Regionali**: filtraggio automatico che esclude Frecce, Italo e Intercity per tutelare i possessori di abbonamento regionale o Metrebus Lazio.
    - **Priorità Regionale Veloce (RV)**: preferisce automaticamente i treni veloci (~33-40 min), fornendo anche tutte le alternative Regionale lento (REG) con pulsanti di navigazione ("< Treno prima", "Treno dopo >") e chip rapidi selezionabili con un tocco.
    - **Binario Live, Binario Programmato e Ritardi**: visualizzazione del binario esatto di partenza e arrivo da Trenitalia, con indicazione del ritardo o anticipo in tempo reale.
    - **Pill di Stato Live Trenitalia, Gestione Ritardi e Avvisi Disservizi**:
      - A fianco al numero del treno è presente la pill con lo stato in tempo reale (_Programmato_, _In orario_, _In viaggio_, _+X min ritardo_, _Anticipo_, _Cancellato_, _Deviato_, _Interruzione linea_).
      - **Orari Reali di Partenza e Arrivo con Ritardo**:
        - **Alla partenza**: l'orario di partenza da rispettare e visualizzato rimane quello ufficiale programmato da orario: il minutaggio di ritardo **non** viene sommato alla partenza, per evitare che lo studente ritardi l'uscita da casa rischiando di perdere il treno se questo recupera tempo o anticipa.
        - **All'arrivo**: il ritardo si applica unicamente all'arrivo a destinazione (es. Roma Tiburtina), indicando l'ora reale di arrivo e ricalcolando le coincidenze con i mezzi urbani per l'aula.
      - Logica temporale intelligente: se l'ora attuale rientra nella finestra di viaggio, viene mostrato lo stato reale di marcia (_In viaggio_, _In orario_ o ritardo effettivo); se il treno deve ancora partire (oggi più tardi o nei giorni successivi), indica chiaramente _"Programmato"_.
      - Monitoraggio disservizi Trenitalia: banner dedicato in caso di treno soppresso/cancellato, deviazioni di percorso, variazioni, interruzioni di linea o biglietti non disponibili.
  - **Supporto Indirizzo Completo di Casa e Correzione Chilometraggio Stazione FS**:
    - Risolto il problema del chilometraggio (15.6 km vs 19 km): l'app in precedenza calcolava la distanza verso il centro storico comunale di Orte (Piazza della Libertà) anziché verso la **Stazione di Orte (Orte Scalo)**, situata a ~3.5 km di distanza.
    - Ora tutte le stazioni ferroviarie (Orte Scalo, Narni Scalo, Orvieto Scalo, ecc.) puntano alle coordinate esatte del piazzale e parcheggio della stazione FS, restituendo **18.5 km (~19 km su Google Maps)** e tempi di guida precisi.
    - Oltre al semplice comune, ora è possibile inserire l'indirizzo esatto di partenza con via e civico (es. `Via Roma 135c`, `Via Amerina 15, Amelia`), con auto-completamento del comune pendolare di riferimento e routing reale turn-by-turn OSRM.
    - **Motore Universale di Analisi della Scorrevolezza e del Traffico (`analyzeRouteFluency`)**:
      - **Completamente Generale e Non Isolato a una Singola Tratta**: eliminata qualsiasi eccezione statica o hardcoded limitata a singole località; l'algoritmo analizza dinamicamente volta per volta qualunque coppia di indirizzo di partenza e stazione ferroviaria su scala nazionale (es. Orte, Latina, Viterbo, Rieti, Fara Sabina, Monterotondo, Civitavecchia, Narni, Terni, Orvieto, ecc.).
      - **Analisi Turn-by-Turn del Percorso**: esamina in tempo reale la distanza metrica OSRM, il tempo base free-flow, la densità di incroci per km e le strade principali percorse (es. SS, SR, SP, arterie urbane).
      - **Calcolo Dinamico dei Colli di Bottiglia e della Scorrevolezza**:
        - _Orari di morbida/fuori punta_: traffico scorrevole e tempi allineati al free-flow di Google Maps (es. 25 min esatti per 18.2 km, 12 min per 8.9 km).
        - _Picco rientro serale (17:15 - 19:15, con culmine alle 18:00)_: stima ponderata su deflusso pendolari, uscite autostradali/superstrade, rotatorie e semafori congestionati.
        - _Punta mattutina (07:00 - 08:35)_: stima ponderata su afflusso pendolari, accesso al piazzale/parcheggi FS e tratti a scorrimento veloce.
        - _Fasce spalla_: transizione graduale del traffico con buffer moderato.
  - **Linee Bus/Pullman Urbani Reali da Google Maps e Coerenza Totale**:
    - Integrata espressamente la linea reale **Pullman 448** utilizzata quotidianamente per raggiungere le sedi Sapienza da Stazione Tiburtina (fermate Tiburtina/Marrucini per Polo Tiburtina RM025/RM158, Tiburtina/Castro Laurenziano per Economia e Plesso Scarpa RM018/RM004/RM014, Piazzale del Verano e De Lollis per Città Universitaria), affiancata dalle linee reali 492, 71, 163 e 310.
    - Per la **Sede Ariosto (RM102 - Via Ariosto 25)**: confermato il collegamento diretto **Bus 649** con discesa alla fermata **Conte Verde/Manzoni** (a soli 180 metri / 2 min dall'aula), oppure **Metro A (fermata Manzoni)**.
    - **Coerenza Titolo-Descrizione Tratte Urbane**: eliminata ogni discrepanza; la descrizione specifica punto di salita, esatta direzione del mezzo, fermata di discesa, minuti a bordo, minuti a piedi e collegamenti alternativi (es. Metro B / Tram).
  - **Ripristino Apertura Diretta App Google Maps**:
    - Reindirizzamento nativo immediato all'app Google Maps tramite schema iOS `comgooglemaps://` (con fallback su web maps): tocca la tratta per aprire direttamente l'app Google Maps con partenza e destinazione già compilate e navigazione live attiva.
    - Banner auto semplificato: mostra unicamente _"Naviga su Google Maps"_.
  - **Rifiniture Grafiche e Tipografiche Schermata Viaggio**:
    - **Visualizzazione Evidente del Traffico Stradale**: banner e badge ad alta visibilità nella tratta in auto che evidenziano chiaramente le condizioni di traffico (_Traffico molto intenso_, _Rallentamenti su strada_, _Ora di punta_ o _Traffico scorrevole_), con badge dedicato per il ritardo stimato e ricalcolo precauzionale dell'orario di partenza.
    - **Palette Cromatica Omogenea (Rosso Sapienza)**: rimossa ogni traccia di azzurrino/ciano (`#38bdf8`) nella sezione Viaggio a favore dell'elegante tema ufficiale Rosso Sapienza (`#822433`, `#e05666`, `rgba(130, 36, 51, ...)`), uniformando pill dei giorni, selettore lezioni, card treno, chips e banner di navigazione con il resto dell'app.
    - **Reindirizzamento Diretto a Trenitalia dalla Card del Treno**: toccando la card del treno regionale (o la relativa tappa nella timeline), il numero del treno viene copiato automaticamente negli appunti e viene aperta istantaneamente la pagina ufficiale di ViaggiaTreno / Trenitalia con pulsante/badge _"Trenitalia"_ visibile.
    - **Header Omogeneo e Rimozione Sottotitolo**: titolo allineato agli standard iOS Large Title del resto dell'app (titolo _"Viaggio"_, dimensione 34, peso 700, medesime spaziature di "Orari") e rimozione del vecchio sottotitolo _"Casa ➔ Sapienza..."_.
    - **Contenitore Liquid Glass Arrotondato Sotto i Giorni della Settimana**: l'header sfumato con effetto Liquid Glass e angoli inferiori arrotondati (raggio 24) racchiude ora titolo, selettore di direzione (Andata/Ritorno) e selettore dei giorni della settimana, terminando esattamente al di sotto dei giorni.
    - Diciture selettore direzione aggiornate a **"Andata"** e **"Ritorno"**: su IPA nativo utilizza il `SegmentedControl` Apple, mentre su Expo Go / non-IPA utilizza il selettore slider a pill con gli stessi colori della barra anni/canali (`#1c1c1e`, `#2c2c2e`, accento rosso Sapienza).
    - Selettore dei giorni nel tab Viaggio allineato a quello della schermata Orario (pill compatte con frecce cicliche prev/next, attivo in rosso Sapienza).
    - Dicitura intestazione lezioni pulita: rimossa la frase _"Tocca una lezione per calcolare il viaggio"_.
    - Badge di stato aggiornato a **"Dati Trenitalia"**.
    - Card del treno riorganizzata ed eliminazione overflow: rimosse le diciture ridondanti _"Regionale veloce consigliato"_ e _"programmato"_ (che sbordavano fuori dalla card); ora il badge treno, la pill di stato e l'eventuale ritardo rimangono perfettamente all'interno dei bordi.
    - Centratura automatica del treno selezionato nello slider orizzontale delle alternative, mantenendo la possibilità di scorrere liberamente la lista.
    - Sezione tappe rinominata in **"TAPPE DEL VIAGGIO"**.
    - Risolto il troncamento con tre puntini (`...`) nei titoli delle tappe: i testi vanno ora a capo in modo fluido e leggibile, con badge della durata allineato in alto a destra.
    - Modal Impostazioni Pendolare: dicitura snella e chiara nella sezione trasporto urbano (_"L’app seleziona automaticamente il mezzo più veloce dalla stazione fino all’aula, esatta direzione."_).

## 1.5.10

### Novità

- **Risolto problema di ri-comparsa del dispositivo dissociato**: quando un dispositivo viene rimosso o dissociato, viene registrato un tombstone di dissociazione permanente nel cloud (`dissociatedDevices`). Questo impedisce al dispositivo rimosso di ri-registrarsi automaticamente tramite il poller live di sincronizzazione in background.
- **Disaccoppiamento e isolamento immediato del dispositivo rimosso**: non appena il dispositivo escluso rileva la dissociazione (o l'assenza dal gruppo), genera un nuovo codice/ID privato e indipendente, disattiva l'auto-sync e interrompe qualsiasi connessione con il vecchio gruppo.
- **Pulsante "Scollega" per il dispositivo corrente**: aggiunto pulsante dedicato "Scollega" sulla scheda "Questo iPhone" nelle Impostazioni per consentire all'utente di abbandonare autonomamente il gruppo di sincronizzazione con un solo tocco.

## 1.5.9

### Novità

- **Sincronizzazione Live in Tempo Reale**: ogni modifica (nuovo dispositivo associato, aggiornamento orario/corso, aggiunta o rimozione presenze, dissociazione) si riflette istantaneamente e in tempo reale su tutti i dispositivi aperti, senza dover ricaricare a mano.
- **Formato Codice Iniziale `ST + 4 Numeri + 1 Lettera`**: il codice cloud iniziale e di generazione segue ora il nuovo formato compatto e chiaro (es. `ST4928X`).
- **Non-conflittualità dei nomi**:
  - Impossibile scegliere nomi/codici personalizzati già in uso da altri utenti sul cloud: l'app verifica e previene conflitti e sovrascritture accidentali.
  - I nomi dei dispositivi all'interno dello stesso gruppo vengono disambiguati automaticamente con numerazione progressiva (es. `iPhone (2)`).
- **Aggiornamento automatico in background per Calendario Apple**: quando l'orario o canale viene modificato tramite sincronizzazione live, se l'utente ha il Calendario Apple attivo, StudICI provvede ad aggiornare automaticamente e in live anche il Calendario Apple, pulendo vecchie lezioni ed evitando calendari o eventi duplicati.

## 1.5.8

### Novità

- **Associazione multi-dispositivo**: rimosso il limite di 2 dispositivi. È ora possibile associare qualsiasi numero di dispositivi (iPhone, iPad, ecc.) allo stesso account cloud; ogni dispositivo associato viene mostrato nell'elenco con possibilità di dissociazione individuale.
- **UISegmentedControl nativo Apple su IPA all'avvio**: il selettore della modalità di onboarding tra _Configurazione Normale_ e _Da Sincronizzazione_ utilizza il controllo nativo iOS `UISegmentedControl` nelle build IPA.
- **Pulizia e aggiornamento automatico orari Calendario Apple**: la sincronizzazione del calendario rileva se il calendario "StudICI - Lezioni Sapienza" esiste già e, in caso di cambi di orario o aggiornamenti, rimuove tutti i vecchi eventi dell'intervallo ricreando quelli aggiornati, azzerando duplicati e orari non più validi.
- **Condivisione ottimizzata per AirDrop & LiveContainer**: il messaggio condiviso include sia il codice testuale semplice sia il link diretto `studici://sync`, garantendo massima compatibilità sia con l'app installata sia avviata tramite LiveContainer.
- **Testi pulsanti semplificati**: etichette aggiornate a "Invia via AirDrop" e "Collega" sia nelle impostazioni che nella schermata di benvenuto.

## 1.5.7

### Novità

- **Configurazione iniziale tramite Sincronizzazione o Normale**: al primo avvio dell'app (o dopo un reset), è ora possibile scegliere tra _Configurazione Normale_ (seleziona corso e canale) oppure _Da Sincronizzazione_ (inserisci il codice del tuo altro dispositivo o usa AirDrop per scaricare subito corso, canali e presenze).
- **Blocco Sincronizzazione automatica non associata**: l'interruttore della sincronizzazione automatica è ora bloccato e non selezionabile finché non sono presenti due dispositivi associati, con avviso esplicativo al tocco.
- **Disattivazione automatica su dissociazione**: dissociando un dispositivo, la sincronizzazione automatica viene disattivata immediatamente.

## 1.5.6

### Novità

- **Modello di Associazione tra 2 Dispositivi**: la sincronizzazione cloud ora richiede obbligatoriamente che due dispositivi siano associati tra loro per poter scambiare i dati, prevenendo sovrascritture o sincronizzazioni isolate.
- **Riconoscimento e visualizzazione del dispositivo associato**: la schermata di sincronizzazione mostra chiaramente il dispositivo corrente e il nome/modello del dispositivo associato (es. _iPhone 13_, data/ora dell'ultimo sync e stato).
- **Funzione Dissociazione istantanea**: nuovo pulsante "Dissocia" che permette di interrompere l'associazione in qualsiasi momento, disattivando la sincronizzazione tra i due dispositivi.
- **Sincronizzazione condizionale**: se non sono associati due dispositivi, l'app avvisa l'utente e sospende la sincronizzazione automatica finché non viene completata l'associazione tramite AirDrop o codice.

## 1.5.5

### Novità

- **Sincronizzazione rapida via AirDrop (1-Tap)**: pulsante dedicato "Invia all'altro dispositivo (AirDrop)" per sincronizzare istantaneamente iPhone, iPad o un secondo telefono con un solo tocco, senza copiare codici a mano.
- **Supporto Deep Link automatico**: aprendo il link inviato via AirDrop o Messaggi (`studici://sync?code=...`), l'app si collega e si sincronizza all'istante.
- **Codici personalizzati facili**: puoi ora personalizzare il tuo codice con un nome facile a tua scelta (es. nickname o matricola) toccando l'etichetta del codice.

## 1.5.4

### Novità

- **Backend Firebase Realtime Database collegato**: sincronizzazione cloud multi-dispositivo attiva sul database Firebase dedicato.
- **Logo ufficiale ripristinato**: tornata l'icona ufficiale sia nella schermata iniziale che nell'onboarding, leggermente ingrandita con resa nitida e angoli stondati.

## 1.5.3

### Novità

- **Sincronizzazione reale tra dispositivi**: corso, canale predefinito e presenze vengono uniti automaticamente tra tutti i dispositivi collegati con lo stesso **Codice Dispositivo** (`STUD-XXXX-XXXX-XXXX`).
- Nuovo campo **"Collega un altro dispositivo"** nel modale Sincronizzazione.
- **Logo vettoriale** (SVG) più grande nella schermata di avvio e nell'onboarding.
- Aggiunto il `README.md` del progetto e questo `CHANGELOG.md`; le note di ogni release GitHub ora riportano le modifiche della versione.

### Correzioni

- La "sync iCloud" precedente salvava solo un file locale all'interno dell'app: i dispositivi non si scambiavano mai i dati. Sostituita con una sincronizzazione bidirezionale con merge per ID (le cancellazioni di presenze si propagano correttamente).
- Il codice di sincronizzazione ora è lungo e non indovinabile (il vecchio formato viene rigenerato automaticamente).

## 1.5.2

- Switch di sincronizzazione automatica spostato solo nel modale Sincronizzazione, senza pop-up.
- Calendario Apple: via nella **posizione**, aula nel **titolo**, note pulite.
- Corretto il bug per cui `UISegmentedControl` dei canali rimbalzava avanti e indietro.

## 1.5.1

- Migrazione a `expo-calendar/legacy`, professore nel titolo degli eventi, pulsanti pill nel modale cloud, `UISwitch` nativo per la sync automatica.

## 1.5.0

- Sincronizzazione (codice di backup), sincronizzazione con Calendario Apple, esportazione PDF di orario settimanale e registro presenze.

## 1.4.x

- Registro presenze con pressione prolungata, `UIContextMenuInteraction` nativo, swipe-to-delete, scheda aula con mappa e indicazioni (Apple Maps / Google Maps), nuovo logo.
