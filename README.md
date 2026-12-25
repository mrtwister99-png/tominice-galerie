# Galerie Tomovnice

Webová galerie vzhledů offline klávesnice Tomovnice pro Android.

- Náhledy se kreslí přímo ze sdílecího kódu `NICE1-…` (starší `TOMO1-…` a `FAZT1-…` se berou taky) (barvy, písma, obrysy, nápovědy).
- Ukázka psaní tahem se stopou a efektem po tahu podle daného vzhledu. Jde o přiblížení, ne o přesnou kopii aplikace.
- Připravené styly: Black&white, No way!, We cute, Go for it!, Night, Easy.
- Účet bez e-mailu, hvězdičky, vlastní příspěvky, veřejné profily autorů.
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
Písma Matcha Block, Super Bopstar, Abrakadaboom, Eazy Chat, Showclick a This Cafe web neobsahuje, náhled je nahradí systémovým.
