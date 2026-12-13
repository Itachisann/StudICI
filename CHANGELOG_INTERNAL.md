# Changelog Interno (Note di Commit & Release - Ciclo successivo a v3.0.6)

Questo file raccoglie in modo strutturato tutti i cambiamenti tecnici effettuati sul codice sorgente di StudICI a partire dal rilascio `v3.0.6`.


### Fix workflow GitHub Actions iOS (`build-ipa.yml`, `build-dev-client.yml`)
- Aggiunta verifica esplicita di `ios/*.xcworkspace` dopo `npx expo prebuild --platform ios --clean` con fallback automatico `pod install || pod install --repo-update`, evitando che un fallimento silenzioso di CocoaPods durante `prebuild` faccia fallire `xcodebuild` con `*.xcworkspace does not exist` (exit code 66).
