# Bestaande klanten zoeken en beheren

## Wanneer Gebruik Je Dit

Gebruik deze werkwijze om een bestaande klant op te zoeken, het klantprofiel te openen en de beschikbare klant- en abonnementsgegevens te bekijken of te beheren.

## Benodigdheden

- Toegang tot Kiwi.
- Minimaal één bekend klantgegeven, zoals postcode en huisnummer, naam, klantnummer, e-mailadres of telefoonnummer.

## Stappen

### Een bestaande klant zoeken

1. Ga in het linkerpaneel naar **Klant Zoeken**.
2. Vul de bekende zoekgegevens in. Postcode en huisnummer staan direct in beeld. Open **Additionele filters** om te zoeken op naam, klantnummer, e-mailadres, telefoonnummer of mandant.
   Gebruik bij naam bijvoorbeeld **Van Dijk** of **Van Dijk, Anna**. Een huisnummer zonder toevoeging vindt ook adressen met die toevoeging. IBAN en geboortedatum kun je controleren nadat je een klant hebt geselecteerd.
3. Kies eventueel een of meer mandanten om de zoekopdracht te beperken.
4. Selecteer **Zoeken** of druk in een zoekveld op Enter.
5. Controleer de resultaten in het middenpaneel. De lijst toont onder andere naam, adres, abonnementen en abonnee- of klantnummer.

### Een klant selecteren

1. Zoek de juiste klant in de resultatenlijst.
2. Selecteer de resultaatregel of kies **Bekijken**.
3. Controleer bovenaan de naam, het adres, het e-mailadres, het telefoonnummer en de laatste vier cijfers van de bankrekening.
4. Lees bij **Abonnementen en lidmaatschappen** de titelcode, volledige titel, looptijd en betaalgegevens. Actieve uitgaven staan bovenaan. **Onbekend** betekent dat KIWI het betreffende gegeven niet kan vaststellen. Artikelen hebben een eigen lijst.
5. Open **Wijzigingen en geschiedenis**. Bij een Abel-klant kies je de uitgave en daarna de geldigheidsperioden, klachten of onderbrekingen. Hier staan ook de bijbehorende memo’s. Een toekomstige ingangsdatum heeft het label **Toekomstig**. Bij een KIWI-klant vind je de contactmomenten ook in het rechterpaneel.

De tekst **Selecteer een klant om geschiedenis te zien** betekent dus dat eerst via **Klant Zoeken** een resultaat moet worden geopend. Er is geen aparte klantselectie in het paneel **Contact Geschiedenis**.

### Klantgegevens beheren

1. Open de klant via de resultatenlijst.
2. Kies **Bewerken** voor een wijzigbare KIWI-klant. Abel-klanten hebben de bronactie **Gegevens bekijken**.
3. Pas de benodigde klantgegevens of marketingvoorkeuren aan.
4. Sla het formulier op.
5. Open de klant opnieuw en controleer de wijziging. De melding over de outbox geeft aan dat de opgeslagen gegevens voorlopig zijn.

Andere beschikbare acties staan in het klantprofiel bij de klant en de abonnementen, bijvoorbeeld **Editie Verzenden**, **Klacht Redactie** en abonnementsacties. Welke acties beschikbaar zijn, hangt af van de bron en status van de klantgegevens.

## Verifiëren

- Na het kiezen van een resultaat is het zoekresultatenscherm vervangen door het klantprofiel.
- De geselecteerde naam en contactgegevens staan bovenaan het profiel.
- Het rechterpaneel toont de contactgeschiedenis of de melding **Geen contactgeschiedenis beschikbaar**.
- Na een ondersteunde wijziging toont Kiwi een bevestiging en worden de opgeslagen gegevens opnieuw geladen.

## Foutafhandeling

### Geen zoekresultaten

- **Symptoom:** er verschijnt geen resultatenlijst.
- **Controle:** controleer de spelling en verwijder filters die mogelijk te specifiek zijn, waaronder de mandantselectie.
- **Oplossing:** zoek opnieuw met minder gegevens of een ander bekend klantgegeven.

### Zoeken via de backend mislukt

- **Symptoom:** Kiwi toont de melding **Zoeken via backend mislukt**.
- **Controle:** controleer of Kiwi bereikbaar blijft en probeer dezelfde zoekopdracht nogmaals.
- **Oplossing:** meld de storing wanneer een nieuwe poging dezelfde fout geeft.

### Address confirmation before saving

- Opening a person checks the address. An unconfirmed address does not prevent editing.
- Use **Adres corrigeren** to correct it, then save. Other entered profile changes remain available after a failed save.
- Abel profile and bank changes use the protected source editor. Writes require a verified upstream version check.
- Use **Opnieuw controleren** after a provider outage. Other mutations remain blocked until the full address is confirmed.

### Geen contactgeschiedenis beschikbaar

- **Symptoom:** na het selecteren van een klant blijft **Geen contactgeschiedenis beschikbaar** zichtbaar.
- **Controle:** controleer of het klantprofiel is geopend. Voor Abel-klanten staat de beschikbare ordergeschiedenis bij de uitgave.
- **Oplossing:** gebruik het daarvoor aangewezen bronsysteem wanneer historische contactmomenten nodig zijn.

## Bronnen voor deze werkwijze

- [Zoekformulier en klantprofiel](../../templates/base/index.html.twig)
- [Zoeken, resultaten tonen en een resultaat openen](../../assets/js/app/slices/customer-search-slice.js)
- [Klantdetails en abonnementen laden](../../assets/js/app/slices/customer-detail-slice.js)
- [Klantgegevens bewerken en beperkingen voor Subscription API-klanten](../../assets/js/app/slices/subscription-workflow-slice.js)
- [Contactgeschiedenis tonen](../../assets/js/app/slices/contact-history-slice.js)

## Metadata

- Doc type: howto
- Source repo paths:
  - /home/bartdeijkers/kiwi/templates/base/index.html.twig
  - /home/bartdeijkers/kiwi/assets/js/app/slices/customer-search-slice.js
  - /home/bartdeijkers/kiwi/assets/js/app/slices/customer-detail-slice.js
  - /home/bartdeijkers/kiwi/assets/js/app/slices/subscription-workflow-slice.js
  - /home/bartdeijkers/kiwi/assets/js/app/slices/contact-history-slice.js
- Last validated: 2026-11-30
- Owner: ICT Services
- Review cadence: quarterly
- Labels: bink8s, howto, layer-applications
