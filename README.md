# Fahrzeugkosten

## Was die App macht
Mit Fahrzeugkosten behältst du den Überblick über deine Autos. Du legst deine Fahrzeuge an und trägst die Kosten ein, geordnet nach Kostenstellen wie Sprit, Wartung, Versicherung und Reifen. Du kannst eigene Kostenstellen hinzufügen. Du siehst die Kosten für einen Monat, ein Jahr oder einen frei gewählten Zeitraum und kannst zwei Zeiträume für ein Fahrzeug miteinander vergleichen. Die Spritkosten zeigt die App pro 100 km an. Für Elektroautos und Plug-in-Hybride gibt es passende Angaben. Die App funktioniert auch ohne Internet, und deine Daten bleiben nur auf deinem Gerät.

## Veröffentlichen mit GitHub Pages
1. Lege bei github.com ein Repository (Projekt) an und lade die Dateien dort hoch.
2. Öffne im Repository **Settings → Pages**.
3. Wähle bei „Source“ den Eintrag **Deploy from a branch**.
4. Wähle als Branch **main** und den Ordner **/ (root)**.
5. Klicke auf **Save**.
6. Nach kurzer Zeit ist die App erreichbar unter:
   `https://photoslight2018.github.io/fahrzeugkosten/`

Mit einem kostenlosen GitHub-Konto muss das Repository **öffentlich** sein. Dann ist nur der Programmcode öffentlich. Deine Kostendaten liegen nie im Repository und sind dort nicht zu sehen.

## Installieren auf dem iPhone
1. Öffne die Adresse aus GitHub Pages in **Safari**.
2. Tippe auf das Teilen-Symbol (Quadrat mit Pfeil nach oben).
3. Wähle **„Zum Home-Bildschirm“** und dann **Hinzufügen**.
4. Öffne die App jetzt über das neue Symbol auf dem Home-Bildschirm.

**Wichtig:** Gib erst Daten ein, wenn die App über den Home-Bildschirm geöffnet ist. Safari und die installierte App haben getrennte Daten. Daten, die du in Safari eingegeben hast, siehst du in der installierten App nicht.

## Datensicherung
- Deine Daten liegen nur auf deinem iPhone.
- Wenn du die App löschst, sind die Daten weg.
- Erstelle regelmäßig eine Sicherung: **Einstellungen → „Sicherung erstellen“**. Speichere die Datei in **Dateien** oder in **iCloud**.
- Zum Wiederherstellen wähle **„Sicherung einlesen“**. Achtung: Das ersetzt alle aktuellen Daten.
- Der **CSV-Export** erstellt eine Tabelle für Excel. Diese Datei kann die App nicht wieder einlesen. Sie ist nur zum Ansehen gedacht.

## Entwicklung
- Die App braucht keinen Build-Schritt. Die Dateien werden direkt benutzt.
- Tests starten mit: `node --test`
- Wenn du Dateien änderst, erhöhe die Versionsnummer `VERSION` in `sw.js`. Sonst bekommen installierte Apps die Änderungen nicht.
