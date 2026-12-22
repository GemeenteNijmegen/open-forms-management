# ESF-controle

Zoekpagina waarmee functioneel beheerders nakijken of er voor een maand een ESF-taak bestaat en welke statussen die taak heeft gehad. Beheerders
hebben geen toegang tot de Objects API zelf. Deze pagina laat daarom alleen zien wat voor die controle nodig is. De pagina leest alleen en
verandert niets in Objects. Het tabblad Wacht op verwerking toont per periode de taken die afgerond zijn maar nog niet verwerkt.

Een beheerder vult het periodenummer in (YYYYMM), kiest clientnummer of dossiernummer en vult de waarde in. Bij elke gevonden taak staan de periode,
het clientnummer, het dossiernummer, het object-UUID en alle records met index, status en registratiedatum, zoals ze in Objects staan. Herhaalde
statussen blijven staan: bij open, open, afgerond zijn dat drie regels.

```mermaid
flowchart LR
    B[Zoekformulier] --> L[Objects: lijst]
    L --> H[Objects: historie per taak]
    H --> R[Resultaat]
```

## Zoeken

De lijst wordt gefilterd op het ESF-objecttype, soort formtaak, het periodenummer en het gekozen veld, allemaal exact. De periode is het veld
periodenummer in de taak. Aanmaak-, termijn- en verloopdatums doen niet mee, want die kunnen in een andere maand vallen. De browser kan geen eigen
veld of operator meegeven. Elk object wordt daarna in code nog een keer op die voorwaarden gecontroleerd.

Per taak komen alle records uit het history-endpoint, gesorteerd op index. De typeVersion is de schemaversie van het objecttype en geen
volgnummer. Een cliënt heeft per periode één taak en een taak wisselt nooit van periode, dus de historie wordt niet opnieuw op periode
gecontroleerd.

| Situatie | Wat de pagina doet |
|---|---|
| Niets gevonden | Meldt dat er geen ESF-taken zijn voor deze periode en zoekopdracht |
| Ongeldige invoer | Invoermelding, geen aanroep naar Objects |
| Geen recht of ongeldig CSRF-token | 403, geen aanroep naar Objects |
| Audit-start kan niet worden geschreven | Storingsmelding, geen aanroep naar Objects |
| Objects faalt, of de historie is niet compleet | Meldt een probleem met de Objects API, nooit een deelresultaat of "geen resultaat" |

Periodenummer is zes cijfers met een maand van 01 tot en met 12. Het nummer is maximaal 30 tekens en blijft een string, zoals in het
ESFTaak-schema, dus voorloopnullen blijven staan. Alleen een dubbele underscore wordt geweigerd, omdat de Objects API die in een filterwaarde niet accepteert.

## Wacht op verwerking

Toont per periode de ESF-taken met status afgerond die nog niet de status verwerkt hebben: de inwoner heeft het formulier ingediend, de verwerking
volgt nog. Een taak die hier langer staat, kan de beheerder nakijken. Per taak staan de datum van afronden, het OF-nummer en het dossiernummer, de
oudste bovenaan. De Objects API geeft alleen een datum, geen tijd.

```mermaid
flowchart LR
    B[Periode] --> L[Objects: lijst met status afgerond]
    L --> R[Tabel]
```

Eén lijstaanroep op ESF-objecttype, soort formtaak, periode en status afgerond. Met fields komen alleen de getoonde velden mee, dus geen BSN,
clientnummer, naam of formulierdata. Sortering op registratiedatum en uuid houdt de volgorde over pagina's vast. Wijkt een object af van het filter
of komt het dubbel voor, dan volgt een storingsmelding in plaats van een onjuiste lijst. De lijst is een momentopname: verandert er tijdens het
ophalen een status, dan geeft opnieuw opvragen de actuele stand.

## Rechten en audit

esf:view geeft Zoeken, esf:wachtopverwerking geeft Wacht op verwerking en esf:* geeft toegang tot alle tabbladen. Je ziet alleen de tabbladen waar
je recht op hebt. Het recht wordt bij elke aanvraag op de server gecontroleerd, niet alleen door het menu-item te verbergen. De pagina heeft een
eigen read-only token en responses worden niet gecachet.

Beide formulieren gebruiken POST met CSRF, zodat een zoekwaarde niet in een URL komt. Elke handeling geeft een audit-regel bij de start en bij het
einde (ESF_SEARCH en ESF_WACHT_OP_VERWERKING, elk STARTED en FINISHED). Zonder vastgelegde start wordt er niets opgevraagd. De regel van het einde
bevat de medewerker, de periode, het aantal en de object-UUID's en OF-nummers van wat getoond is.

Het clientnummer is herleidbaar naar een persoon. Het staat alleen op het scherm van de zoekactie, niet in logs of audit, en de beheerder moet het
al kennen om erop te zoeken. Logs bevatten ook geen OF-nummers.

## Keuzes

Een eigen Lambda en clientfactory houden het token los van Sport en Woonbehoefte, ten koste van wat herhaling. Er is geen cache of zoekindex: elke
zoekactie leest live, dus een zoekactie kost een lijstaanroep plus een historie-aanroep per taak. Veldautorisatie in de Objects API is bewust niet
gebruikt. De allowlist in de mapping is de grens: alleen periode, nummers, object-UUID en records gaan naar de view, nooit een ruwe response.
