# SIPAGE Hallenmonitor

Digitale Produktionsanzeige für Linux-PCs, Raspberry Pi oder einen zentralen Server mit mehreren Browser-Displays. Node.js ab Version 20, keine npm-Abhängigkeiten oder Build-Schritte. Die Standortbezeichnung und die drei vorgegebenen Hallen sind Beispiele. Weitere Hallen lassen sich direkt in der Verwaltung anlegen oder kopieren; Namen und Bereiche sind dort bearbeitbar.

## Screenshots

Aktuelle Beispielansichten (Version 1.5.0, ohne Firmenlogo) mit gekennzeichneten Demodaten; keine echten Produktionsdaten. Die Hallenanzeige zeigt dauerhaft sichtbare Balkenwerte und verstärkte Linienanzeigen. In der Verwaltung stehen die Speichern-Buttons oben und am Formularende, ohne Inhalte zu überdecken.

### Hallenanzeige im Kiosk-Modus

![Hallenanzeige mit Tagesproduktion, Wochenvergleich und Produktionslinien](docs/screenshots/hallenanzeige.png)

### Geführte Einrichtung

![Einrichtungsassistent mit Fortschritt und IT-Anfrage](docs/screenshots/einrichtung.png)

### Logo-Verwaltung

![Logo-Verwaltung mit neutraler Vorschau und Upload](docs/screenshots/logo-verwaltung.png)

### Verwaltung der Hallenansichten

![Verwaltung mit Seitenmenü, Hallenauswahl und Anzeigeeinstellungen](docs/screenshots/verwaltung.png)

## Start

```sh
npm start
```

Öffnen: http://localhost:3000. Das Standardpasswort ist `password`. Es kann über `ADMIN_PASSWORD` als Umgebungsvariable überschrieben werden. Der Adminbereich ist unter der normalen URL (ohne `kiosk=1`) über „Verwaltung“ erreichbar. Verwaltung → anmelden → Module wählen, Teamnachricht bearbeiten, Datenquelle einrichten → speichern. Einstellungen liegen in `data/config.json` und bleiben bei Neustarts erhalten. Die Sitzung läuft nach acht Stunden ab.

```sh
ADMIN_PASSWORD='eigenes-langes-passwort' HOST=127.0.0.1 PORT=3000 npm start
```

Ohne HOST bindet die App an alle Netzwerkschnittstellen. Für den lokalen Bildschirm reicht `127.0.0.1`. Bei Zugriff im Firmennetz die Firewall entsprechend begrenzen und HTTPS über einen Reverse Proxy verwenden; mit `COOKIE_SECURE=1` werden Sitzungscookies nur per HTTPS gesendet. Anzeige und Kennzahlen-Datenquelle sind je Halle einstellbar. Proalpha-Verbindungsdiagnose und Gerätesteuerung gelten für die gesamte Installation. API-Schlüssel werden in der lokalen Konfigurationsdatei gespeichert, nicht an Displays ausgeliefert.

## Proalpha anbinden

Die eigenständige Verwaltung liegt unter http://localhost:3000/admin. Es gibt kein Modal mehr. Mit `password` anmelden; eine Sitzung bleibt acht Stunden gültig. „Abmelden“ beendet sie serverseitig. Verbindungsdaten sind nur über die geschützte Admin-API lesbar; Tokens werden nie zurückgeliefert.

### Dokumentierte Read-API-Endpunkte

Die folgenden Pfade stammen aus den OpenAPI-Spezifikationen des [Proalpha-API-Portals](https://api.proalpha.services/proalpha-erp/v96). Der öffentliche Portalpfad `v96` ist keine Adresse Ihrer Firmeninstallation.

| Zweck | GET-Pfad | Relevante Felder |
| --- | --- | --- |
| Produktionsaufträge / Soll | `/api/web/v1/readapi/production/workorder_order/_00001/list` | `Produktionsmenge`, `EndTermin`, `AuftragsStatus`, `Firma` |
| Arbeitsgänge / Mengen | `/api/web/v1/readapi/production/workorder_operation/_00001/list` | `ProduktionsMenge`, `FertigMenge`, `BasisRessource`, `fertig`, `EndTermin` |
| Hallen- und Linienzuordnung | `/api/web/v1/readapi/production/workorder_operationres/_00001/list` | `Ressource`, `ProzessBereich`, `IdentAkt` |

Spezifikationen: [Aufträge](https://api.proalpha.services/proalpha-externproduction-workorder-order-00001-v1.json), [Arbeitsgänge](https://api.proalpha.services/proalpha-externproduction-workorder-operation-00001-v1.json), [Ressourcen](https://api.proalpha.services/proalpha-externproduction-workorder-operationres-00001-v1.json).

Unter „Proalpha-Verbindung“ Host/IP mit Protokoll und Port eintragen, z. B. `http://proalpha.firma.local:35053`. Port 35053 ist nur das Dokumentationsbeispiel. Die tatsächliche Adresse und einen freigegebenen Bearer-Token liefert Ihre IT. Ein optionaler Mandant wird als Header `x-pa-company` übermittelt. Leer verwendet den Standardmandanten des Tokens. Der Token wird ohne `Bearer ` eingegeben; ein gespeicherter Token bleibt beim Leerlassen erhalten.

„Proalpha jetzt abrufen“ ruft alle drei Read-Endpunkte mit `limit=5&offset=0` ab und prüft das dokumentierte Antwortformat `{ "data": [...] }`, vorhandene Feldnamen sowie Feldmetadaten über den jeweiligen `/metadata`-Pfad. Pro Endpunkt erscheinen Ergebnis und verständliche Fehlerhinweise, etwa bei HTTP 401, 403, 404, DNS-/Netzfehlern oder falschem JSON. Leere Listen zählen nicht als erfolgreich geprüfte Mengenwerte. Der Test erzeugt keine Produktionsbuchung und verwendet keine Company-List-Abfrage, da diese laut eigener Spezifikation Basic Auth verlangt.

### Vom Rohdatensatz zur richtigen Kennzahl

Ein erfolgreicher Read-API-Test bestätigt noch keine korrekten Tages- und Wochenkennzahlen. `FertigMenge` steht am Arbeitsgang, die ausgewertete Spezifikation beschreibt dort jedoch kein tatsächliches Buchungsdatum. `EndTermin` darf nicht als Fertigmeldedatum verwendet werden. Die IT muss eine Quelle für **datierte Fertigmeldungen** bestätigen und festlegen:

- Welche freigegebenen Aufträge fertige Geräte statt Baugruppen betreffen.
- Welche Ressourcen/Prozessbereiche den Hallen entsprechen.
- Welcher letzte Geräte-Arbeitsgang gezählt wird, damit ein Gerät nicht mehrfach zählt.
- Ob das Tages-Soll nach geplantem Endtermin berechnet wird und welche Status gelten.
- Welche Zeitzone, Tagesgrenze und Kalenderwoche für die Produktion gelten.
- Welche Quelle den tatsächlichen Linienstatus liefert.

Die Anzeige bleibt bis zur fertigen Zuordnung im Demomodus. Ein Kennzahlen-Adapter setzt die bestätigte Produktionslogik um und liefert das nachstehende Anzeigeformat. Unter „Daten für das Display“ auf „Geprüfter Kennzahlen-Adapter“ umstellen, Adapter-Server und Endpunkt eintragen, optional Adapter-Token ergänzen. `/api/signage/production` ist ein Vorschlag **für den eigenen Adapter**, kein Proalpha-Standardendpunkt. Der Hallenmonitor ergänzt `?hall=halle-01` (bzw. halle-02/halle-03).

„Anzeige-Abruf prüfen“ lädt die Kennzahlen wirklich und zeigt eine Soll-/Ist-Vorschau. Beim Speichern einer echten Datenquelle wird der Abruf erneut ausgeführt und das vollständige Format geprüft. Fehler verhindern die Aktivierung und lassen die gespeicherte Konfiguration unverändert. Displays übernehmen geänderte Module und Nachrichten ihrer Halle beim nächsten Abruf innerhalb von 30 Sekunden.

Beispielantwort des Endpunkts:

```json
{
  "updatedAt": "2026-12-12T10:30:00Z",
  "daily": { "actual": 186, "target": 240 },
  "weekly": {
    "actual": 986,
    "target": 1200,
    "days": [
      { "day": "Mo", "actual": 238, "target": 240 },
      { "day": "Di", "actual": 254, "target": 240 },
      { "day": "Mi", "actual": 231, "target": 240 },
      { "day": "Do", "actual": 263, "target": 240 },
      { "day": "Fr", "actual": 0, "target": 240 }
    ]
  },
  "lines": [
    { "name": "Linie 01", "product": "SiLine Snack & Combi", "actual": 78, "target": 96, "status": "running" },
    { "name": "Linie 02", "product": "SÜ 2020", "actual": 64, "target": 80, "status": "running" },
    { "name": "Linie 03", "product": "Siamonie", "actual": 44, "target": 64, "status": "changeover" }
  ]
}
```

Zahlen werden als JSON-Zahlen geliefert. Linienstatus: `running`, `changeover` oder `stopped`. `lines` kann leer sein. Die Wochenwerte sind kumulierte Werte der gewählten Halle. Der Demomodus nutzt eine ausdrücklich gekennzeichnete Beispielwoche, unabhängig vom aktuellen Datum. Die Aktualisierung erfolgt alle 30 Sekunden. Bei Fehlern bleiben bereits geladene Werte mit ihrem letzten Zeitstempel stehen; ein sichtbarer Hinweis meldet den Ausfall. Fehler bei der ersten Abfrage blenden Produktionskarten aus. Ohne Netzverbindung wird nicht auf Demodaten umgeschaltet.

## Linux / Kiosk

App nach `/opt/hallenmonitor` kopieren. Einen dedizierten Benutzer `signage` anlegen; dieser benötigt Schreibrechte für `/opt/hallenmonitor/data`. Node installieren und den tatsächlichen Node-Pfad in der mitgelieferten systemd-Vorlage prüfen. Datei `deploy/hallenmonitor.service` nach `/etc/systemd/system/` kopieren. `/etc/hallenmonitor.env` mit Dateirechten 600 anlegen:

```ini
ADMIN_PASSWORD=ein-langes-eigenes-passwort
HOST=127.0.0.1
PORT=3000
```

Dienst aktivieren:

```sh
sudo systemctl daemon-reload
sudo systemctl enable --now hallenmonitor
```

Im grafischen Autostart des Linux-Benutzers einen Chromium-Kiosk starten (Programmname je nach Distribution `chromium` oder `chromium-browser`):

```sh
chromium --kiosk --noerrdialogs 'http://localhost:3000/?hall=halle-01&kiosk=1'
```

Pro Bildschirm `hall=halle-01`, `hall=halle-02` oder `hall=halle-03` setzen. Der Kiosk-Modus zeigt Uhr und Schriftzug ohne Verwaltungsnavigation. Für die Verwaltung `/admin` öffnen. Automatisches Anmelden und Abschalten des Bildschirmschoners werden im Linux-Desktop eingerichtet. Die Hallenwahl der Display-URL hat Vorrang vor der Standardhalle beim Laden.

## Prüfung

`npm run check` prüft die JavaScript-Syntax. `npm test` prüft Read-API-Abrufe, Bearer-/Mandantenheader, Mengenbegrenzung, Feldmetadaten, leere Listen, HTTP-Fehler, JSON-Fehler, geschützte Konfiguration, Passwortanmeldung, Abmeldung und die geprüfte Aktivierung der Anzeigequelle mit lokalen Testservern. Die Tests schreiben in ein temporäres Verzeichnis. Browserprüfung: eigenständige Adminseite, Anmeldung, Ausfüllhilfe und Speichern. Der echte Firmenabruf erfordert weiterhin die interne Serveradresse und einen freigegebenen Token.

## Hallenansichten und Kiosk

Verwaltung: **http://localhost:3000/admin**, Standardpasswort `password` (über `ADMIN_PASSWORD` überschreibbar). Die Startseite enthält einen sichtbaren Link „Kiosk-Ansicht“. In der Verwaltung hat jede Halle zusätzlich einen direkten Vorschau- und Kiosk-Link.

Die Verwaltung hat ein linkes Menü für Hallenansicht, Datenquelle, Proalpha-Verbindung, Datenzuordnung, Gerät/​Wochenplan und Projekt/Updates. Rechts ist jeweils ein Bereich sichtbar. Auf schmalen Bildschirmen wird das Menü zur Bereichsauswahl. Der aktive Bereich ist über den URL-Anker direkt aufrufbar (z. B. `/admin#proalpha`); Entwürfe bleiben bei Bereichswechseln erhalten.

Unter „Hallenansicht bearbeiten“ sind die Konfigurationen getrennt: Überschrift, Untertitel, Module, Teamnachricht, Linienfilter und Kennzahlen-Datenquelle gehören zur ausgewählten Halle. Sie können zwischen Hallen wechseln, ohne ungespeicherte Entwürfe zu verlieren; „Einstellungen speichern“ speichert alle Entwürfe gemeinsam. Verlassen der Seite mit Entwürfen löst eine Rückfrage des Browsers aus. Vorschau-Links zeigen den gespeicherten Stand. Die Proalpha-Verbindungsdiagnose und die Gerätesteuerung gelten für die gesamte Installation.

„Standardhalle beim Öffnen“ bestimmt die Halle ohne URL-Parameter. Für die Displays immer eine feste URL verwenden:

- Halle 01: `http://localhost:3000/?hall=halle-01&kiosk=1`
- Halle 02: `http://localhost:3000/?hall=halle-02&kiosk=1`
- Halle 03: `http://localhost:3000/?hall=halle-03&kiosk=1`

Ein Linienfilter beschränkt die Linienkarte auf exakte Namen (z. B. `Linie 01, Linie 03`). Er ändert keine Summen; diese müssen im Hallenadapter richtig aggregiert sein. Bei mehr als drei Linien wechselt die Anzeige alle 15 Sekunden zwischen Seiten. Eine Woche darf 1–7 Tageswerte enthalten, damit das Diagramm im TV-Layout bleibt. Bestehende globale Einstellungen werden beim ersten Start automatisch auf unabhängige Hallenansichten übertragen.

## Aktualisierung und Offline-Betrieb

Der Browser lädt Konfiguration und Produktionswerte **alle 30 Sekunden**. Nach Wiederherstellung der Verbindung versucht er den Abruf erneut; ein Browser-`online`-Ereignis löst ebenfalls einen Abruf aus. Eine Internetverbindung ist für die Anzeige nicht nötig, solange der lokale App-Server und die Proalpha-/Adapter-Schnittstelle im Firmennetz erreichbar sind.

Bei einem API- oder Netzwerkausfall:

- Der App-Server hält je Halle den letzten erfolgreichen echten Datenstand im Speicher und unter `data/cache/` auf der Festplatte. Ein Serverneustart verliert diesen Stand nicht.
- Im Browser werden die öffentliche Anzeige-Konfiguration und der letzte Datenstand je Halle zusätzlich lokal gespeichert. Sie enthalten keine ERP- oder Adapter-Zugangsdaten.
- Gespeicherte Werte sind ausdrücklich als alter Datenstand mit Datum und Uhrzeit gekennzeichnet. Die App erfindet keine aktuellen Zahlen und schaltet nicht auf Demodaten um.
- Bei einer neuen Datenquelle/anderen Zugangsdaten wird ein alter Servercache nicht verwendet. Browserstände werden anhand der serverseitigen Quellenkennung geprüft.
- Ein Service Worker hält das lokale Dashboard samt CSS, JavaScript und Logo für einen erneuten Aufruf ohne App-Verbindung bereit, **nachdem die App einmal erfolgreich geladen wurde**. Das funktioniert auf `localhost` oder per HTTPS. Bei einem unverschlüsselten Zugriff über eine LAN-IP erlauben Browser Service Worker üblicherweise nicht. Bereits geöffnete Seiten behalten ihre Werte trotzdem. Die Adminseite und API-Antworten werden vom Service Worker nicht gespeichert.
- Wenn noch nie ein erfolgreicher Abruf stattfand oder der lokale Speicher gelöscht wurde, wird „Keine Daten verfügbar“ angezeigt.

## Linux: RTC-Wake und Shutdown

Die Gerätesteuerung betrifft **den Linux-Rechner, auf dem diese App läuft**. Bei einer zentralen Installation werden dadurch alle daran angeschlossenen Displays von der App getrennt. Das Ein-/Ausschalten des Fernsehers selbst erfordert eine passende TV-Einstellung, HDMI-CEC oder separate Steuerung. Ein ausgeschalteter PC lässt sich nicht durch seine eigene Webapp erreichen; der nächste Start wird vorher mit der Hardware-Uhr programmiert.

Voraussetzungen: Linux mit systemd, Python ab 3.9 (ZoneInfo/Zeitzonendaten), `rtcwake` aus util-linux und eine RTC mit `/sys/class/rtc/rtc0/wakealarm`. RTC-Wake aus dem ausgeschalteten Zustand muss im BIOS/UEFI unterstützt, freigegeben und am Zielgerät tatsächlich getestet sein. Die Hardware ist entscheidend; nicht jedes Gerät unterstützt das. Quelle: [rtcwake-Handbuch](https://man7.org/linux/man-pages/man8/rtcwake.8.html).

Die Node-App läuft weiter ohne Root-Rechte. Die IT installiert einen kleinen separaten, root-eigenen Helfer. Er liest ausschließlich den validierten Wochenplan und kurzlebige Geräteanforderungen, programmiert per `rtcwake -m no` den nächsten Start und ruft erst danach `systemctl poweroff` auf. Ein fehlgeschlagener RTC-Aufruf verhindert das Herunterfahren. Es gibt keine freie Shell-Befehlsausführung aus der Weboberfläche.

1. App wie oben unter `/opt/hallenmonitor` installieren und als Benutzer `signage` betreiben. In der Verwaltung den **deaktivierten** Wochenplan einmal speichern, damit `data/config.json` existiert.
2. RTC-Wake durch die IT am konkreten Gerät testen. Beispielsweise `sudo rtcwake -m no -s 300` programmiert nur einen Alarm; es fährt nicht herunter. Einen vollständigen Aus-/Einschalttest führt die IT vor Ort durch. Hardware-Uhr und Betriebssystem müssen korrekt konfiguriert sein.
3. Helfer und Timer installieren:

```sh
sudo install -d -o root -g root -m 755 /usr/local/libexec
sudo install -o root -g root -m 755 deploy/sipage-power.py /usr/local/libexec/sipage-power.py
sudo install -o root -g root -m 644 deploy/sipage-power.service /etc/systemd/system/sipage-power.service
sudo install -o root -g root -m 644 deploy/sipage-power.timer /etc/systemd/system/sipage-power.timer
sudo systemctl daemon-reload
sudo systemctl enable --now sipage-power.timer
sudo systemctl start sipage-power.service
```

4. In der Verwaltung „Gerätestatus prüfen“ wählen. Erst bei bereitem Linux-Helfer und bestätigtem Hardwaretest „RTC-Wake am Gerät geprüft“ setzen, Wochenplan aktivieren und speichern.

Der Plan enthält sieben Tage mit Start- und Ausschaltzeit in der gewählten Zeitzone (Standard Europe/Berlin). Die Startzeit muss am selben Tag vor der Ausschaltzeit liegen. Inaktive Tage werden übersprungen; beispielsweise startet der PC nach Freitagabend erst Montagmorgen. Nicht existierende Uhrzeiten am Beginn der Sommerzeit werden übersprungen. Der Timer prüft minütlich und fährt zur gespeicherten Ausschaltminute herunter; verpasste Ausschaltzeiten werden absichtlich nicht nachgeholt.

„Nächsten Start programmieren“ setzt nur den nächsten RTC-Alarm. „Jetzt herunterfahren“ benötigt die Rückfrage im Browser und einen aktiven, bestätigten Plan; zuerst wird der nächste Start programmiert. Diese Funktionen sind auf macOS und bei fehlendem/zu altem Helferstatus gesperrt. Es wird keine Aus-/Einschaltfunktion simuliert. Logs: `journalctl -u sipage-power.service`; die Statusdatei liegt unter `data/power-status.json`.

Deaktivieren: Plan in der App deaktivieren und speichern. Einen schon programmierten RTC-Alarm bei Bedarf vor Ort mit `sudo rtcwake -m disable` löschen; `sudo systemctl disable --now sipage-power.timer` beendet die minütliche Prüfung.

## GitHub und Updates

Projekt: **https://github.com/Schello805/sipage**. Der Link steht auch in der Verwaltung. Beim Öffnen und danach stündlich wird die jüngste stabile GitHub-Release-Version mit der installierten `package.json`-Version verglichen. Falls noch keine Release existiert, wird die Paketversion auf dem Standardbranch geprüft. „Jetzt auf Updates prüfen“ prüft sofort. Ohne GitHub-Verbindung erscheint „Updateprüfung nicht möglich“; das ist keine Bestätigung, dass die App aktuell ist.

Updates werden angezeigt, nicht automatisch ausgeführt. Die IT lädt einen geprüften neuen Stand herunter, behält `data/` und lokale Umgebungsvariablen bei und startet den App-Dienst neu. Bei Änderungen am Root-Helfer muss die IT auch dessen root-eigene Kopie erneuern. Für neue Veröffentlichungen Version in `package.json` und Service-Worker-Cachekennung in `public/sw.js` erhöhen und optional eine GitHub-Release mit `vX.Y.Z` anlegen. Ein privates Repository kann mit einem lokal konfigurierten, nur lesenden `GITHUB_TOKEN` abgefragt werden.

Lokale Konfiguration, Passwörter/Tokens, Cache und Geräteanforderungen unter `data/` sowie `.env` sind von der Veröffentlichung ausgeschlossen. GitHub Actions führt auf Node 20 und 22 Syntax-, Integrations- und Python-Helfertests aus.

Zusätzlicher Testbefehl für den RTC-Helfer (führt keinen echten Shutdown aus):

```sh
python3 -m unittest discover -s test -p 'test_*.py'
```


## Hallen anlegen und kopieren

Unter `/admin#hallen` stehen neben der Hallenwahl **„Neue Halle“** und **„Halle kopieren“** zur Verfügung. Namen, Bereich und eine eindeutige Hallen-ID eingeben, den Entwurf anlegen und anschließend **„Einstellungen speichern“** wählen. Die automatisch vorgeschlagene ID kann vor dem Anlegen angepasst werden; sie besteht aus Kleinbuchstaben, Zahlen und Bindestrichen. Jede ID erzeugt eine eigene Display-URL, z. B. `/?hall=halle-ost&kiosk=1`, und wird an den Kennzahlen-Adapter weitergereicht.

Kopien übernehmen Module, Überschrift, Nachricht, Linienfilter und Verbindungsdaten. Gespeicherte Adapter-Tokens werden beim Speichern ausschließlich serverseitig übernommen und nie an den Browser ausgeliefert. Die Kopie beginnt im Demomodus, damit vor dem Aktivieren echter Zahlen die ERP-Zuordnung für ihre neue Hallen-ID geprüft werden kann. Auch ungespeicherte Hallenentwürfe lassen sich kopieren. Änderungen an einer Kopie beeinflussen die ursprüngliche Ansicht nicht.

Hallenname und Bereich sind nachträglich bearbeitbar. IDs bleiben stabil, damit eingerichtete Fernseher ihre URL weiterverwenden können. Hallen können über „Halle löschen“ in den lokalen Papierkorb verschoben und über „Gelöschte Hallen wiederherstellen“ zurückgeholt werden. Die letzte aktive Halle ist geschützt. Bis zu 100 Hallen können in einer Installation gespeichert werden. Neue Display-Links sind erst nach erfolgreichem Speichern verfügbar. Vorhandene Installationen übernehmen ihre bisherigen drei Hallen und Einstellungen automatisch.

## Schrift und Layout

Die Verwaltung nutzt die verfügbare Fensterbreite mit linkem Menü und einem Inhaltsbereich. Größere Beschriftungen, Bedienelemente und Hilfetexte verbessern die Lesbarkeit. Die variable Schrift **Inter** wird lokal aus `public/inter-latin.woff2` geladen und gehört zum Offline-Cache des Dashboards. Es erfolgen beim Öffnen keine Anfragen an Google Fonts. Schriftlizenz: `public/inter-license.txt` (SIL Open Font License 1.1).


## Geführte Einrichtung

`/admin#einrichtung` öffnet den Assistenten. Ohne einen anderen URL-Anker ist er die Startansicht nach der Anmeldung. Für die ausgewählte Halle zeigt er vier Schritte: dauerhaft angelegte Halle, gewählte Anzeigeinhalte, erfolgreich geprüfter Kennzahlen-Abruf und gespeicherte Einstellungen. Ein Demo-Zustand bleibt ausdrücklich als solcher gekennzeichnet. Das bloße Eintragen einer Adresse zählt nicht als Abrufprüfung; die Kennzahlen müssen über „Anzeige-Abruf prüfen“ erfolgreich geladen werden. Die Prüfung gilt für die aktuellen Verbindungsfelder in dieser Sitzung und wird nach Änderungen an ihnen nicht mehr als passend angezeigt.

Die Vorlage für die IT enthält Hallenname, ID und benötigte Leseschnittstellen sowie die offenen Fragen zu Fertigmeldungen und Aggregation. Sie kann kopiert oder als Textdatei heruntergeladen werden. Zugangsdaten sind darin nie enthalten, und die App verschickt keine Nachrichten. Die letzten Schritte erklären Kiosk-Betrieb, Netzwerkausfall-Test und den optionalen Linux-Wochenplan.


## Fernansicht und Bearbeitungsumfang

Die Wochenbalken zeigen ihre Mengen dauerhaft an: bei ausreichend hohen Balken kontrastreich innen, bei kleinen oder Nullwerten darüber. Die Platzierung passt sich der tatsächlichen Balkenhöhe beim Größenwechsel an. Im Kiosk-Modus sind Liniennamen, Stückzahlen und Fortschrittsbalken vergrößert. Die Fernlesbarkeit muss am Fernseher unter den tatsächlichen Lichtbedingungen und aus der vorgesehenen Entfernung geprüft werden.

App-eigene Hallen und Ansichten unterstützen Erstellen, Lesen, Bearbeiten, Kopieren und Löschen mit Wiederherstellung. Verbindungen und gespeicherte Tokens können über die jeweiligen Entfernen-Schaltflächen gelöscht werden. Proalpha wird ausschließlich lesend angesprochen. Produktionsdaten werden in dieser App nicht erstellt, bearbeitet oder gelöscht.


## App-Daten löschen und wiederherstellen

„Halle löschen“ entfernt die ausgewählte Halle samt Ansicht aus dem aktiven Betrieb. Die App verschiebt sie in den lokalen Papierkorb; sie kann dort wiederhergestellt werden. Die Standardhalle wird bei Bedarf auf eine verbleibende Halle umgestellt. Mindestens eine aktive Halle muss bestehen bleiben. Ein ungespeicherter Hallenentwurf kann direkt verworfen werden; vor dem Löschen gespeicherter Hallen müssen offene Entwürfe gespeichert werden.

Die API verwendet `DELETE /api/halls/{id}` und `POST /api/halls/{id}/restore` und verlangt eine Admin-Anmeldung. Aktive Hallen-URLs bleiben beim Bearbeiten stabil; gelöschte IDs sind bis zur Wiederherstellung für eine Neuanlage gesperrt. Stale Admin-Entwürfe können Hallen nicht wiederbeleben. Der Papierkorb bleibt einschließlich Verbindungsdaten in der geschützten lokalen Konfiguration für eine Wiederherstellung gespeichert; die Admin-API liefert davon nur Name, ID und Löschdatum aus.

Server-Caches der gelöschten Hallen werden bereinigt. Online-Displays entfernen auch ihre Browser-Snapshots beim nächsten Konfigurationsabruf und zeigen bei entfernten Hallen einen Hinweis, statt auf eine fremde Halle auszuweichen. Ein vollständig offline befindliches Display kann die Löschung erst nach Wiederverbindung erkennen und zeigt bis dahin gegebenenfalls seinen ausdrücklich gekennzeichneten alten Datenstand.

„Adapter-Token entfernen“, „Datenquelle entfernen“, „Proalpha-Token entfernen“ und „Verbindung entfernen“ sind speicherbare Änderungen der lokalen App-Konfiguration. Beim Entfernen eines Adapter-Tokens wird der Livebetrieb der Halle deaktiviert; sie wechselt zu Demodaten. Bei Quellenänderungen wird der zugehörige Servercache entfernt. Leere Token-Felder ohne Entfernen-Aktion behalten vorhandene Schlüssel bei. Texte lassen sich durch Leeren der Eingabefelder entfernen; Module werden durch die Schalter deaktiviert. Globale Geräte- und Programmeinstellungen bleiben einzelne bearbeitbare Einstellungen und sind keine separaten ERP-Datensätze. Es werden keine Produktionsdatensätze im ERP verändert oder gelöscht.


### Speichern ohne verdeckte Inhalte

Die Speichern-Leiste steht am normalen Formularende und schwebt nicht über den Eingabefeldern. Ein zusätzlicher Speichern-Button in der Kopfzeile ist nach der Anmeldung verfügbar. Beide Buttons speichern dieselben Hallenentwürfe und Geräteeinstellungen und werden während des Speicherns gemeinsam deaktiviert.


## Logo verwalten

Unter `/admin#logo` können Administratoren ein Firmenlogo hochladen, ersetzen und entfernen. Ohne Logo wird neutral **SIPAGE** angezeigt. Die Einstellung gilt für alle Hallen und für die Verwaltung. Unterstützt sind PNG, JPEG und WebP bis 2 MB; SVG wird nicht als Upload angenommen. Das Bild wird vor dem Upload im Browser geprüft. Ein transparenter Hintergrund ist für die dunkle Anzeige sinnvoll.

Upload und Entfernen speichern sofort; dabei bleiben andere offene Hallenentwürfe erhalten. Der Alternativtext ist bearbeitbar und kann über „Einstellungen speichern“ übernommen werden. Die App speichert die Bilddatei ausschließlich lokal unter `data/branding/`, mit einer aus dem Inhalt berechneten Dateikennung. Nur das aktuelle Logo wird über die öffentliche Bildroute ausgeliefert; ersetzte und entfernte Dateien werden gelöscht. Datenverzeichnis und hochgeladene Logos werden nicht auf GitHub veröffentlicht.

Displays übernehmen die globale Logo-Konfiguration beim nächsten Abruf innerhalb von 30 Sekunden. Das Dashboard hält auch das Logo über seinen Service Worker offline vor, nachdem es einmal geladen wurde. Ein offline befindliches Display kann eine Logoänderung erst nach erneuter Verbindung übernehmen. Die GitHub-Screenshots werden mit einer getrennten Demoinstanz ohne konfiguriertes Firmenlogo erstellt.
