# Galerie Tomovnice

Webová galerie vzhledů offline klávesnice Tomovnice pro Android.

- Náhledy se kreslí přímo ze sdílecího kódu `NICE1-…` (starší `TOMO1-…` a `FAZT1-…` se samy převedou na `NICE1-…`) (barvy, písma, obrysy, nápovědy).
- Ukázka psaní tahem se stopou a efektem po tahu podle daného vzhledu. Jde o přiblížení, ne o přesnou kopii aplikace. Umí i stopu Random linka, úspěšné slovo All Stars a navázání ocasu na další tah.
- Připravené styly: Black&white, No way!, We cute, Go for it!, Night, Easy.
- Účet bez e-mailu, hvězdičky, vlastní příspěvky, veřejné profily autorů.
- Vlastní písmo: autor uvede název a `https://` odkaz (soubor se nenahrává) a může přiložit snímek klávesnice. Za licenci odpovídá autor příspěvku, viz [pravidla](public/pravidla.html) (`/pravidla`). Každý může klávesnici nahlásit; správce (`GALLERY_ADMINS`) nahlášené vidí v profilu a smí je smazat.
- Smazání účtu: stránka [`/smazani-uctu`](public/smazani-uctu.html) (česky i anglicky), adresa je uvedená v Google Play Console, proto se nesmí měnit.
- **Design dne** nahoře: velká klávesnice, na které se rovnou píše. Každý den je to další z nejlepších.
- **Živá zeď**: klávesnice na kartách píšou samy; velikost dlaždice určuje počet zkopírování.
- **Showroom** (tlačítko Zkus nebo klepnutí na kartu): textové pole v barvách vzhledu (text je vždy systémovým písmem) a pod ním klávesnice. Funguje ťukání, tah, podržení (háčky a čárky), velká písmena, znaky pod ?123, návrhy slov i klávesnice počítače. Šipka vedle křížku klávesnici schová a zase vysune. Slova z tahu hledá jednoduché porovnání tvaru, není to dekodér z aplikace.
- Barvy stránky se přelévají do barev vybraného designu.
- Fotku ke klávesnici prohlížeč sám zmenší a převede na JPG, takže zmizí i údaj o poloze.
- Tlačítko **Použít** na Androidu otevře Tomovnici (`intent://k/KÓD`), kde se vybere profil k nahrazení; jinde kód zkopíruje. V prohlížeči postaveném na WebView se stránka neopouští: kód se zkopíruje, aplikace se zkusí otevřít ve skrytém rámu a když se to nepovede, ukáže se rada.
- Adresa `/k#KÓD` ukáže sdílený vzhled s tlačítky Použít a Kopírovat kód; kód se na server neposílá.
- `/.well-known/assetlinks.json` ověřuje odkazy pro aplikaci. Další otisky podpisových klíčů (např. z Google Play) jdou přidat proměnnou `GALLERY_APP_CERTS` (oddělené čárkou).
- Adresa `/pridat#KÓD` (kód `NICE1-…`) otevře přidávání s už vyplněným kódem; nic se neodesílá samo.

Veřejná adresa: zatím není nasazeno.

## Spuštění

```
npm ci
npm test
npm start
```

Server běží na `http://localhost:3000`. Nasazení na telefon: [README-HOMEDROID.md](README-HOMEDROID.md).

## Písma

Licence písem použitých v náhledech: [public/fonts/LICENSES.txt](public/fonts/LICENSES.txt).
Písma Matcha Block, Super Bopstar, Abrakadaboom, Eazy Chat, Showclick, This Cafe a Geet Block web neobsahuje, náhled je nahradí systémovým.
