# Entwurf: Ergänzung der Datenschutzerklärung (Textsuche, Konten, Abo)

Stand 2026-11-30. Ergänzt den bereits freigegebenen Abschnitt zu Karte und Connector. **Nicht veröffentlicht.** Die Freigabe ist Benjamins Sache; die Konten- und Abo-Funktionen sollen erst danach sichtbar werden.

## Suche in Worten auf der Karte

Wenn Sie auf 1sensedata.com/map eine Suche in Worten eingeben, senden wir den eingegebenen Text an Anthropic PBC (USA). Anthropic setzt ihn in Suchfelder um, z. B. Ort, Größe oder Nutzung. Wir übermitteln nur diesen Text, keine Kontodaten. Anthropic verarbeitet ihn als Auftragsverarbeiter nach seinen Bedingungen für die API-Nutzung.

Wir selbst speichern den eingegebenen Text nicht. Gespeichert wird nur das Suchergebnis (Kriterien und gefundene Flurstücke), wie bei jeder Suche, für 90 Tage. Für die Begrenzung der Suchen pro Tag zählen wir einen Hashwert Ihrer IP-Adresse (Löschung nach 7 Tagen). Bei angemeldeten Nutzern zählen wir stattdessen die Konto-ID.

## Konto (Anmeldung über Clerk)

Für Anmeldung und Kontoverwaltung nutzen wir Clerk, Inc. (USA) als Auftragsverarbeiter. Clerk speichert Ihre Anmeldedaten, z. B. die E-Mail-Adresse und ggf. die Verknüpfung mit einem Google-Konto.

Bei uns liegt nur die von Clerk vergebene Konto-ID, zusammen mit dem, was Sie speichern:
- gespeicherte Suchen (mit dem zugehörigen Suchergebnis),
- gemerkte Flurstücke mit Ihrer optionalen Notiz.

Diese Daten bleiben gespeichert, bis Sie sie entfernen oder Ihr Konto löschen. „Konto und gespeicherte Daten löschen“ entfernt beides sofort, bei uns und bei Clerk.

Rechtsgrundlage ist die Vertragserfüllung (Art. 6 Abs. 1 lit. b DSGVO).

## Abo (Zahlung über Stripe)

Bezahlte Abos wickelt Stripe Payments Europe, Ltd. (Irland) ab. Zahlungsdaten geben Sie direkt bei Stripe ein; wir erhalten sie nicht. Bei uns liegen nur:
- die Stripe-Kunden- und Abo-Kennung,
- der Abo-Status und das Ende des Abrechnungszeitraums.

Diese Angaben verknüpfen wir mit der Konto-ID. Wir bewahren sie für die Dauer des Abos auf und danach, soweit handels- und steuerrechtliche Aufbewahrungspflichten das verlangen.

Rechtsgrundlage: Art. 6 Abs. 1 lit. b und c DSGVO.

## Offene Punkte für die Freigabe

- **Drittlandübermittlung (Anthropic, Clerk; USA):** Grundlage nennen, z. B. EU-US Data Privacy Framework oder Standardvertragsklauseln, je nach den Verträgen, die Benjamin abschließt.
- **Kontakt für Datenschutzanfragen:** wie im Hauptabschnitt (info@ oder bl@, noch offen).
- **Clerk-Einstellung:** „Allow users to delete their accounts“ im Clerk-Dashboard ausschalten. Sonst kann ein Konto bei Clerk gelöscht werden, ohne dass unsere gespeicherten Daten mit entfernt werden. Gelöscht wird dann über unseren Button „Konto löschen“.
