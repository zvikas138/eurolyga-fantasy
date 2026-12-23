# EL Fantasy – Eurolygos Fantasy Challenge padėjėjas

Asmeninė programėlė telefonui (PWA), kuri prieš kiekvieną turą:

- rodo naujausią informaciją apie visus Eurolygos žaidėjus (statistika, forma, kaina, traumos, kitas varžovas);
- prognozuoja, kiek fantasy taškų kiekvienas surinks kitame ture, ir trumpai paaiškina **kodėl**;
- siūlo geriausią **starto penketą, 6-ąjį žaidėją ir kapitoną** (+ saugesnį kapitono variantą) iš jūsų sudėties;
- siūlo geriausius **mainus** (iki 4) pagal jūsų banką, o dvigubą savaitę – ir abiem turams iš karto;
- parodo **idealią komandą** iš 100 kreditų palyginimui.

Viskas nemokama: duomenis surenka GitHub Actions, programėlė talpinama GitHub Pages, o jūsų komanda saugoma tik telefone.

```
pipeline/   Python: duomenų surinkimas, prognozė, backtest, optimizatorius (PuLP)
web/        PWA: React + Vite + TypeScript
data/       JSON failai, kuriuos skaito programėlė (+ rules.json, prices.csv)
.github/workflows/   automatinis atnaujinimas, publikavimas, testai
```

---

### Statistika (📊): gyvi rezultatai, išplėstinė statistika, forma, patikra

Naujas meniu punktas **„Statistika“** turi keturias dalis:

- **Gyvai** – turo rungtynės. Vykstančių rungtynių rezultatas, kėlinys ir laikas atnaujinami **kas 30 s** tiesiai iš
  oficialaus Eurolygos „live“ API (užklausos siunčiamos tik kol ekranas atidarytas ir programėlė matoma; fone – sustoja).
  Paspaudus rungtynes – rezultatas kėliniais ir pilnas protokolas: MIN, PTS, FG, 2P, 3P, FT (su %), OR, DR, REB, AST, STL,
  TOV, BLK, BLKA, PF, FD, +/-, PIR, sezono PIR vidurkis, komandų sumos ir nežaidę (DNP), bei įvertinimas **🔥 užsidegęs / 🧊 atšalęs
  šiose rungtynėse** – PIR lyginamas su žaidėjo sezono vidurkiu, perskaičiuotu pagal sužaistas minutes (±6 PIR).
  ● – žaidėjas šiuo metu aikštėje, jūsų žaidėjai paryškinti.
  **Gyva pergalės tikimybė:** prie kiekvienų rungtynių – juosta „ZAL 22% · 78% PAM“. Prieš rungtynes rodoma modelio prognozė,
  vykstant – skaičiuojama iš rezultato, likusio laiko ir prognozuoto skirtumo: galutinis skirtumas ~ N(dabartinis skirtumas +
  prognozuotas skirtumas · likusio laiko dalis, 12,5 · √likusio laiko dalis). Išskleidus rungtynes – grafikas, kaip tikimybė
  keitėsi per visas rungtynes (iš rungtynių eigos).
- **Komandos** – puolimo ir gynybos rodikliai (ORtg, DRtg, NET, valdymai, TS%, eFG%, 3P%, 2P%, FT%, 3PA dalis, AST%, TOV%,
  ORB%, DRB%, varžovų taiklumas ir kt.) su vieta lygoje; visos / namie / svečiuose / paskutinės 5 rungtynės.
- **Žaidėjai** – puolimo (USG%, TS%, AST%, TOV%, AST/TO, ORB% …), gynybos (DRB%, STL%, BLK%, +/-) ir **formos** lentelės.
  Forma: paskutinių 3 rungtynių PIR lyginamas su ankstesniu vidurkiu; 🔥 – ≥ 1,5 standartinės paklaidos ir ≥ 3 PIR virš,
  🧊 – tiek pat žemiau. Filtrai: komanda (ir „Mano komanda“), paieška, minimalus rungtynių skaičius, forma.
- **Žaidėjai → On/Off** – kaip komandai sekasi, kai žaidėjas aikštėje: ORTG, DRTG, NRTG ir jų skirtumas (DIFF) nuo to,
  kai žaidėjas ant suolo, POSS (komandos valdymai jam esant aikštėje), POSS%, PTS, PTSA, +/-, REB% ir REB% (DIFF).
  Skaičiuojama iš rungtynių eigos (`pipeline/elf/onoff.py`): sekami keitimai, kiekvienas metimas, bauda, atkovotas kamuolys
  ir klaida priskiriami abiem penketams aikštėje; baudos – penketui, buvusiam aikštėje pražangos metu. Podėlyje
  (`data/cache/onoff_E2026.json`) saugomos tik kiekvienų rungtynių sumos.
- **Patikra** – kiek mūsų reikšmių sutampa su basketnews.com (įskaitant On/Off).

**Kaip skaičiuojama ir tikrinama.** Visą išplėstinę statistiką pipeline skaičiuoja pats iš oficialių rungtynių protokolų
(`pipeline/elf/advanced.py`, formulės – faile). Po kiekvienų naujų rungtynių (darbo eiga rungtynių vakarais vyksta kas valandą
iki 23:47 UTC) rezultatas palyginamas su basketnews.com išplėstine statistika (`pipeline/elf/verify_stats.py`) – dvi užklausos,
tik kai atsirado naujų rungtynių arba basketnews dar nebuvo atsinaujinęs. basketnews duomenys nepublikuojami – saugoma tik
suvestinė ir didžiausi neatitikimai. Dabar sutampa ~96 % reikšmių; skirtumai – rodikliuose, kuriuos basketnews skaičiuoja iš
rungtynių eigos (tikri valdymai aikštėje), o mes – pagal minučių dalį. Rodikliai, kuriems reikia rungtynių eigos (on/off,
penketų reitingai, „stops“), neskaičiuojami; On/Off skaičiuojamas.

### Traumos pagal komandas

„Traumos“ ekrane sąrašas sugrupuotas pagal komandas ta pačia tvarka kaip basketnews.com traumų puslapyje. Laukelyje **„Komanda“** galima
pasirinkti bet kurią Eurolygos komandą – tada rodomi tik jos traumuoti žaidėjai (komandos su jūsų žaidėjais pažymėtos ★). Pasirinkimas
įsimenamas.

### Kapitono perkėlimas vykstant turui

Kai turas jau vyksta, „Komanda“ kortelėje rodoma lentelė **„Kapitono perkėlimas“** (trumpa eilutė – ir „Šis turas“ ekrane).
Kapitoną galima perkelti tik žaidėjui, kurio rungtynės dar neprasidėjo. Jei kapitonas jau sužaidė ir surinko X taškų, perkėlimas
apsimoka tik tada, kai naujas kapitonas surinks daugiau nei X (dabartinis kapitonas praranda ×2, naujas jį gauna). Kiekvienam dar
nežaidusiam penketo žaidėjui rodoma likusių rungtynių prognozė, tikimybė viršyti X (pagal prognozę ir taškų svyravimą) ir vidutinis
pokytis. Patariama perkelti, jei vidutinis pokytis ≥ +1 tšk. Prognozės likusioms turo rungtynėms (`live` laukas `players.json`)
skaičiuojamos kiekvieno duomenų atnaujinimo metu.

## 1. Įjungimas (vieną kartą, ~5 min.)

1. **Repozitorija turi būti vieša** (nemokamas GitHub Pages veikia tik su viešomis).
   Jūsų komanda ten nepatenka – ji saugoma tik telefone.
2. **GitHub Pages**: repozitorijoje *Settings → Pages → Build and deployment → Source* pasirinkite
   **GitHub Actions**.
3. **Actions**: *Settings → Actions → General*:
   - *Actions permissions* – „Allow all actions and reusable workflows“;
   - *Workflow permissions* – **Read and write permissions** (kad robotas galėtų įrašyti naujus duomenis).
4. Skirtuke **Actions** atidarykite „Atnaujinti duomenis“ → **Run workflow** (pirmą kartą rankiniu būdu).
   Po kelių minučių programėlė bus adresu `https://<jūsų-vartotojas>.github.io/<repozitorijos-pavadinimas>/`.

### Kada atnaujinami duomenys

| Kada | Grafikas (UTC) |
|---|---|
| Kasdien 3 kartus | 05:17, 11:17, 17:17 |
| Rungtynių dienomis (antr.–penkt.) | kas valandą 15:47–22:47 |
| Rankiniu būdu | Actions → „Atnaujinti duomenis“ → Run workflow |

Backtest perskaičiuojamas kartą per dieną (ryte). Jei šaltinis nepasiekiamas, skriptas nelūžta:
palieka ankstesnius duomenis, o programėlėje rodoma „⚠ dalis šaltinių nepasiekiami“.

> GitHub automatiškai išjungia suplanuotus paleidimus, jei repozitorijoje 60 dienų nebuvo jokios veiklos.
> Kol robotas įrašo duomenis, to nenutiks. Jei vis dėlto nutiko – Actions skirtuke paspauskite „Enable workflow“.

---

## 2. Įdiegimas į telefoną

### iPhone (Safari)
1. Atidarykite programėlės adresą **Safari** naršyklėje (ne Chrome – iOS leidžia diegti tik per Safari).
2. Paspauskite **Bendrinti** (kvadratas su rodykle aukštyn).
3. Pasirinkite **„Į pradžios ekraną“** (*Add to Home Screen*) → **Pridėti**.
4. Paleiskite iš pradžios ekrano – atsidarys per visą ekraną, be naršyklės juostų.

### Android (Chrome)
1. Atidarykite adresą **Chrome** naršyklėje.
2. Paspauskite **⋮** (viršuje dešinėje) → **„Įdiegti programą“** arba **„Pridėti prie pradžios ekrano“**.
3. Patvirtinkite **Įdiegti**.

Programėlė veikia ir **be interneto** – rodomi paskutiniai atsisiųsti duomenys, o viršuje matosi,
kada jie atnaujinti. Atnaujinti galima mygtuku ↻.

---

## 3. Kaip naudotis

1. **Komanda** – įveskite savo 10 žaidėjų ir trenerį (paieška pagal poziciją), **banką** (kiek kreditų
   rodo žaidimas) ir **likusių mainų** skaičių. Arba „Šis turas“ → „Ideali komanda“ → „Kopijuoti į mano komandą“.
2. **Šis turas** – penketas aikštelėje, 6-asis, treneris, suolelis, kapitonas (K) ir saugesnis variantas,
   siūlomi mainai su paaiškinimais. Prie „Galiu keisti žaidėjų“ nurodykite, kiek mainų leidžia žaidimas
   (įprastai 4, bet gali būti ir iki 11). Pasiūlymai perskaičiuojami automatiškai, lentelėje matyti,
   kiek taškų prideda 1, 2, … mainai. Paspaudus eilutę rodomas tas planas. Su daug mainų lyginama ir
   su idealia komanda (visišku perstatymu). Mygtukas „Pritaikyti“ atnaujina jūsų sudėtį programėlėje
   (žaidime mainus atlikite patys).
3. **Žaidėjai** – filtrai (pozicija, komanda, kaina, rūšiavimas pagal prognozę / vertę / formą).
   Paspaudus žaidėją – kortelė: paskutinių rungtynių grafikas, kitas varžovas, priežastys, traumos statusas.
4. **Traumos** – vienu paspaudimu pažymėkite „Nežais / Abejotinas / Sveikas“. Rankinis įrašas
   turi pirmenybę ir **iškart** perskaičiuoja rekomendacijas. „Auto“ grąžina šaltinio statusą.
5. **Tvarkaraštis** – artimiausi turai, dvigubos savaitės, jūsų žaidėjų rungtynės paryškintos,
   modelio tikslumas ir šaltinių būsena.

**Atsarginė kopija**: „Komanda“ → „Eksportuoti“ (JSON failas) / „Importuoti“. Duomenys laikomi
naršyklės `localStorage` – jei išvalysite Safari duomenis, jie dings, todėl eksportuokite.

---

## 4. Kainos

Kainos imamos dviem būdais (prioriteto tvarka):

1. **Rankinis taisymas programėlėje** (žaidėjo kortelė → „Pataisyti kainą“) – galioja tik jūsų telefone.
2. **`data/prices.csv`** repozitorijoje – galioja visiems skaičiavimams (ir idealiai komandai).
3. **Automatinis viešas sąrašas** (givemestats.com) – atnaujinamas kas paleidimą.

Oficialaus žaidimo kainų API reikalauja prisijungimo, todėl jis nenaudojamas.
**Trenerių kainų automatinis šaltinis neturi** – jas reikia įrašyti į `prices.csv`.

### Kaip atnaujinti `prices.csv`

GitHub svetainėje atidarykite `data/prices.csv` → pieštuko ikona → redaguokite → *Commit changes*.

```csv
id,name,team,position,price,note
HC_ZAL,,ZAL,HC,6.5,Zalgirio treneris
,Sylvain Francisco,ZAL,G,15.2,
011987,,,G/F,12.0,dvi pozicijos
```

- `id` – Eurolygos žaidėjo kodas (matomas programėlėje per eksportą) arba `HC_<KOMANDA>` treneriui;
  jei nežinote – palikite tuščią ir įrašykite `name` + `team`.
- `team` – Eurolygos komandos kodas (ZAL, MAD, ULK, OLY, PAN, BAR, …).
- `position` – `G`, `F`, `C`, `HC` arba kelios: `G/F`, `F/C`.
- `price` – kreditai (taškas arba kablelis).

Programėlėje „Komanda“ → „Rankiniai kainų pataisymai“ parodo jūsų pataisymus jau CSV formatu –
galite juos nukopijuoti į failą.

Po pakeitimo paleiskite „Atnaujinti duomenis“ (arba palaukite kito automatinio paleidimo).

---

## 5. Taisyklės (`data/rules.json`)

Visos žaidimo taisyklės – viename faile, kurį skaito ir Python, ir programėlė:
biudžetas, sudėtis (4G/4F/2C + treneris), ≤6 iš vieno klubo, leistinos formacijos (2-2-1, 1-2-2,
2-1-2, 1-3-1, 3-1-1), daugikliai (penketas/6-asis/treneris 100 %, suolas 50 %, kapitonas ×2),
mainai per turą, taškų formulė (PIR + 10 % už pergalę) ir trenerio taškų lentelė.

Patvirtinta iš oficialaus žaidimo konfigūracijos: sudėtis, ≤6 iš klubo, kapitonas ×2.
**Nepatvirtinta oficialiai** (iš PIRScout / FantaSheet): formacijos, ar +10 % taikomas neigiamam PIR,
trenerio taškų lentelė (+10/+20/+25, −5/−10/−20). Jei žaidime matote kitaip – pakeiskite `rules.json`.

---

## 6. Prognozės modelis

Tikėtini taškai = bazė × minutės × varžovas × namai/išvyka × pergalės bonusas × trauma:

- **bazė** – forma (paskutinės 5 rungtynės, naujesnės svarbesnės) ir sezono vidurkis, kai rungtynių mažai –
  sutraukiama link praeito sezono vidurkio;
- **minutės** – paskutinių 3 rungtynių minučių tendencija;
- **varžovas** – kiek fantasy taškų varžovas leidžia tos pozicijos žaidėjams, palyginti su lygos vidurkiu;
- **namai / išvyka** – koeficientas iš duomenų;
- **kas prieš jį žais** – žaidėjo kortelėje rodoma, kiek varžovas leidžia tos pozicijos žaidėjams
  (vieta lygoje) ir varžovo tos pozicijos rotacija (minutės, atkovoti, perimti + blokai, PIR, traumos).
  „Žaidėjai“ → „Rūšiuoti: Varžovas“ – palankiausi varžovai. Backtest'e bandyta ir daugiau: kokias
  statistikas varžovas leidžia (taškus, atkovotus, rezultatyvius perdavimus), ar nežais varžovo tos
  pozicijos gynėjai, žaidėjo rezultatai prieš tą komandą anksčiau, stipresnis ar naujesniais
  duomenimis paremtas koeficientas. Nė vienas iš šių būdų prognozių nepagerino (tarpusavio istorija
  net pablogino), todėl modelyje paliktas tik varžovo koeficientas pagal poziciją;
- **pergalės bonusas** – +10 % × pergalės tikimybė (žr. „Pergalių prognozė“ žemiau);
- **trauma** – nežais 0, abejotinas 0.5, tikėtinai žais 0.9;
- **komandos draugų traumos** – kai nežais reguliariai žaidžiantis žaidėjas, pusė jo produkcijos
  (alpha 0.5) perskirstoma likusiems, tos pačios pozicijos žaidėjams – 3 kartus daugiau. Jei žaidėjas
  nežaidžia jau seniai, jo nebuvimas jau atsispindi draugų formoje ir antrą kartą neskaičiuojamas.
  Backtest'e su tikrais nebuvimais tai pagerino žaidėjų eiliškumą (koreliaciją) ir panaikino
  sistemingą komandos draugų prognozių sumažinimą. Rankinis traumos žymėjimas programėlėje
  iškart perskaičiuoja ir draugų prognozes;
- **keli turai į priekį** – mainai ir ideali komanda gali būti vertinami 1, 2 ar 3 turams
  (svoriai 1 / 0.85 / 0.7: tolimesni turai mažiau patikimi, be to, dar bus mainų). Taip renkami
  žaidėjai, kurių kelios artimiausios rungtynės palankios, ir mažiau švaistoma mainų.

**Pergalių prognozė** (naudojama pergalės bonusui ir trenerių taškams). Kiekvienos komandos jėga
taškais skaičiuojama iš rezultatų skirtumų, įvertinant, prieš ką žaista (pergalė prieš stiprią
komandą verta daugiau) ir namų pranašumą (3 tšk.). Naujesnės rungtynės svarbesnės: rungtynių svoris
mažėja perpus kas 30 dienų. Sezono pradžioje jėga remiasi praeito sezono jėga (verta ~10 rungtynių).
Jei traumų sąraše yra rotacijos žaidėjas, komandos jėga šiek tiek sumažinama
(0.1 tšk. už kiekvieną jo vidutinį PIR tašką). Rezultato skirtumo neapibrėžtumas – 12.5 tšk.
Backtest'as (kiekvienas turas prognozuojamas tik iš ankstesnių duomenų):

| Sezonas | Atspėta | Log loss | Skirtumo paklaida | Senas modelis | Visada šeimininkai |
|---|---|---|---|---|---|
| 2026–27 | **63.1 %** | 0.637 | 9.7 tšk. | 60.0 % (0.668) | 52.3 % |
| 2025–26 | **63.0 %** | 0.635 | 9.2 tšk. | 62.2 % (0.638) | 64.1 % |

Programėlėje „Tvarkaraštis“ prie kiekvienų būsimų rungtynių paryškintas favoritas, jo pergalės
tikimybė ir tikėtinas skirtumas. Prieš turo terminą prognozės užšaldomos, o po rungtynių prie
rezultato rodoma ✓ arba ✗ ir turo „atspėta X/10“.
**Trenerio pakeitimas.** Trenerių darbo laikotarpiai imami iš Eurolygos API
(`clubs/{club}/people`). Jei komanda šį sezoną pakeitė trenerį, jos rungtynės iki pakeitimo
komandos jėgai sveria 0.3 karto, o praeito sezono jėga – perpus mažiau. Taip greičiau
atsižvelgiama į formą su nauju treneriu. Backtest'e: šiame sezone log loss pagerėjo
0.633 → 0.625, praeitame sezone (10 keitimų) – beveik neutralu. Bandyta ir žaidėjų formai su nauju
treneriu suteikti daugiau svorio, bet žaidėjų prognozės nuo to pablogėjo, todėl tai išjungta.
Lentelėje paspaudus komandą rodomas treneris, nuo kada jis dirba ir rezultatas su juo.

Didžiausią naudą duoda praeito sezono jėga sezono pradžioje.

**Turnyrinė lentelė** („Tvarkaraštis“ → „Lentelė“, `data/standings.json`): pergalės, pralaimėjimai,
taškų skirtumas ir paskutinių 5 rungtynių forma. Lygiosios sprendžiamos kaip Eurolygoje
(tarpusavio pergalės, tarpusavio skirtumas, bendras skirtumas). Skiltyje „Prognozė“ likusios
reguliaraus sezono rungtynės sumodeliuojamos 5000 kartų pagal tą pačią komandų jėgą. Rodomas
tikėtinas pergalių skaičius ir tikimybės baigti top-4, top-6 (atkrintamosios) bei top-10 (play-in). Traumų korekcija backtest'e beveik
nieko nekeitė, todėl palikta maža.

**Backtest** (`data/backtest.json`, programėlėje „Tvarkaraštis“): kiekvienas praėjęs turas
prognozuojamas tik iš ankstesnių duomenų ir lyginamas su tikrais taškais bei paprastu sezono vidurkiu
(vid. absoliuti paklaida, koreliacija, kiek top-20 atspėta).

**Tikras tikslumas** (`data/history/`, `data/tracking.json`): prieš kiekvieno turo terminą prognozės
„užšaldomos“, o po turo palyginamos su realiais taškais. Rodoma ir kiek surinko siūlyta ideali komanda
bei geriausia įmanoma komanda (žinant rezultatus). Programėlė taip pat įsimena jūsų rekomenduotą
penketą ir kapitoną prieš terminą ir po turo parodo, kiek jie realiai surinko. Praeito turo rezultatas
rodomas „Mano komanda“ viršuje (kiekvieno žaidėjo taškai, vaidmuo ir kiek būtų surinkęs geriausias
įmanomas penketas). Jei žaidime pasirinkote kitą kapitoną, jį galima pataisyti. Visų turų suvestinė –
„Tvarkaraštis“ → „Mano rezultatai“.

---

## 7. Kūrėjui

```bash
# Python
cd pipeline
pip install -r requirements.txt
python -m elf.build              # surinkti + prognozė + optimizavimas
python -m elf.build --backtest   # + backtest
python -m pytest -q tests

# PWA
cd web
npm install
npm run dev      # http://localhost:5173 (nukopijuoja ../data į public/data)
npm test
npm run build
```

Duomenų šaltiniai: oficialus Eurolygos API (`api-live.euroleague.net`, `live.euroleague.net` – tie patys,
kuriuos naudoja paketas `euroleague-api`), traumos – basketnews.com, kainos – givemestats.com.
Užklausos ribojamos (pauzės, podėlis `data/cache/`, naujų boxscore'ų tik po keliolika per turą).
