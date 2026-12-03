# Zwijnaarde GTA

Een top-down open-world spel in de stijl van *GTA London*, gespeeld op het echte
stratenplan van Zwijnaarde (Gent): van de **Zandvoordestraat** tot de
**Sint-Vincentiusschool** (Hutsepotstraat 27) en de buurt errond.

**Spelen:** open `index.html` in een browser (geen installatie of server nodig),
of zet GitHub Pages aan op deze repository.

## Besturing

| Toets | Actie |
|---|---|
| Pijltjes / WASD | rijden of lopen |
| Spatie | handrem (driften) |
| Shift | sprinten (te voet) |
| E / F / Enter | in- of uitstappen, auto kapen |
| M | grote kaart met straatnamen |
| P / Esc | pauze |
| Q | claxon (voetgangers springen opzij) |
| R | andere zender in de auto: Studio Brussel, Radio 1, MNM, Radio Zwijnaarde (chiptune), uit |
| N | alle geluid aan/uit |
| H | hulp tonen/verbergen |

Op een gsm of tablet verschijnen een joystick (links) en knoppen GAS / REM / E (rechts).

## Wat zit erin

- Echte kaart: 1869 gebouwen, 201 wegen (incl. E17/E40, tramlijn 2, Schelde-arm,
  parken, bossen, begraafplaatsen) uit OpenStreetMap, met nep-3D gebouwen.
- Verkeer dat rechts rijdt over het echte stratennet, voetgangers op de stoepen.
- 52 echte zaken en plaatsen met een bord op het dak (pictogram + naam): Dorpsfriet,
  't Friethuisje, Dakwerken Jürgen Devreese, Nieuwe Melac, Kring Melac,
  Sint-Niklaaskerk, VC Zwijnaarde, Top Pizza, Broodjeszaak Tzwijntje,
  Keurslager Luc & Marleen, Het Gouden Hoofd, Carrefour Market, apotheek,
  dokters, banken, enz. De borden gebruiken generieke pictogrammen, geen echte logo's
  (die zijn auteursrechtelijk beschermd).
- 25 missies met ophalen en afleveren tussen die zaken, o.a. friet van Dorpsfriet
  naar de kantine van VC Zwijnaarde, Jürgens ladder naar het lekkende kerkdak,
  een busdienst met de CM-bus en een voetbaltraining.
- Voetbal: een bal op het A-terrein van VC Zwijnaarde met doelen; trap hem te voet
  of duw hem met je auto (GOAL = + € 50).
- De CM-bus rijdt mee in het verkeer en kan je zelf besturen.
- QustomDot (Technologiepark-Zwijnaarde 66) staat op de kaart, met de missie
  "Quantum-koerier": breng een koffer quantumdots heelhuids naar de school (één harde klap
  en ze zijn kapot; dubbele beloning).
- Game over als je omvergereden wordt, als je auto ontploft (30 s nadat hij begint te
  branden) terwijl je erin zit of ernaast staat, of als de politie je neerschiet.
- Politie met sterren stapt uit als ze dichtbij is en schiet op je; je gezondheid (♥)
  herstelt na 5 s zonder treffers. In de auto raken de kogels je auto.
- Spuiterij op de P+R Hekers (fictief): rij erin met je auto, voor € 100 krijgt hij een
  nieuwe kleur, wordt hij hersteld en ben je al je politiesterren kwijt.
- Vernielzucht-frenzy (fictief, rode 💥 aan de parking bij VC Zwijnaarde): ram binnen 75 s
  20 verkeerspionnen, vuilnisbakken en borden omver die langs de straten verschijnen.
- Geluid, live gegenereerd met de Web Audio API: motor met 5-versnellingsbak
  (toerental, schakelen, terugslagen bij gas los, verschillende klank per auto),
  rij- en windgeruis, voorbijrijdend verkeer, piepende banden, botsingen,
  sirenes, claxon, deuren, missiejingles en Radio Zwijnaarde.
- Politie met sterrensysteem (★ tot 5), achtervolging over het wegennet, "GEPAKT!".
- Radar (minimap), straatnaam-banner, schade, rook en remsporen.

## Kaartdata

- Bron: OpenStreetMap-API, bounding box 50.9940–51.0098 N, 3.7040–3.7195 E (incl. Technologiepark),
  opgehaald op 3 december 2026.
- Omgezet naar meters t.o.v. 50.9999 N / 3.71175 E (equirectangulaire projectie,
  fout < 0,1 % op deze schaal) en vereenvoudigd met Douglas-Peucker
  (1,2 m voor gebouwen, 1,5 m voor wegen). Gebouwen < 12 m² en kleine
  voetwegeltjes/bomenrijen zijn weggelaten.
- Het schoolgebouw is gelabeld via het OSM-adrespunt Hutsepotstraat 27; in OSM
  zelf is het gebouw niet als school getagd.
- © OpenStreetMap-bijdragers, beschikbaar onder de
  [Open Database License (ODbL)](https://www.openstreetmap.org/copyright).

## Bronnen voor de zaken

- Alle zaken behalve de twee hieronder: OpenStreetMap (naam, positie en adres).
- Dorpsfriet (Frituur Eethuis Dorpsfriet), Dorpsstraat 36: KBO-gegevens via
  [Gouden Gids](https://www.goudengids.be/bedrijf/Gent/L621562264/Frituur+Eethuis+Dorpsfriet/);
  positie = OSM-adrespunt Dorpsstraat 36.
- Dakwerken Jürgen Devreese, Zandvoordestraat 170:
  [dakwerken-devreese.be](http://www.dakwerken-devreese.be/); positie = OSM-adrespunt
  Zandvoordestraat 170.
- QustomDot, Technologiepark 66: [microled-info.com](https://microled-info.com/qustomdot);
  positie = OSM-gebouw Technologiepark-Zwijnaarde 66.
- Radiozenders: openbare mp3-streams van de VRT (icecast.vrtcdn.be). Ze werken via GitHub
  Pages of lokaal; in sommige omgevingen (bv. een Claude-artifact) blokkeert de browser externe audio.
- De CM-bus is in het spel een fictieve bus; de route en haltes zijn niet echt.
- De missieverhalen zijn verzonnen.

## Bestanden

- `index.html` – startscherm en canvas
- `game.js` – spellogica, fysica, AI, missies, weergave
- `sound.js` – geluid (Web Audio API)
- `map-data.js` – gecomprimeerde kaartdata

Fan-project, niet verbonden aan Rockstar Games.
