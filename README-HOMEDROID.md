# Galerie Tomovnice – nasazení v Homedroidu (telefon Poco)

Postup vychází z dokumentace Homedroidu. Na telefonu zatím **není vyzkoušený**, názvy položek se můžou lišit.

## 1. Telefon, aby server neusínal (HyperOS)

- Nastavení → Aplikace → Spravovat aplikace → Homedroid → Spořič baterie → **Bez omezení**.
- Tamtéž zapnout **Automatické spouštění**.
- V přehledu spuštěných aplikací kartu Homedroidu podržet a **zamknout**.
- Telefon nechat na nabíječce.

## 2. Homedroid

1. V aplikaci **Start server**, opsat si adresu dashboardu a heslo.
2. Na počítači ve stejné Wi-Fi otevřít `http://<IP-telefonu>:8800`.

## 3. Nasazení z GitHubu

Deployments → New deployment → From Git:

| Pole | Hodnota |
| --- | --- |
| Name | `tominice-galerie` |
| Port | `3000` |
| Repository URL | `https://github.com/mrtwister99-png/tominice-galerie.git` |
| Branch | `main` |
| Runtime | Node.js |
| Build command | `npm ci --omit=dev` |
| Start command | `npm start` |
| Proměnné | `NODE_ENV=production` |

Kontrola ve Wi-Fi: `http://<IP-telefonu>:3000/api/health` vrátí `{"ok":true}` a `http://<IP-telefonu>:3000` ukáže šest stylů.

Databáze je zabudovaná v Node (`node:sqlite`), takže na telefonu není potřeba Python ani překladač. Vyžaduje Node 22.13 nebo novější.

## 4. Veřejná adresa (Cloudflare Tunnel)

Pro stálou adresu je potřeba **vlastní doména**.

1. Založit účet na Cloudflare, přidat doménu a u registrátora přepnout nameservery.
2. V Homedroidu modul **Cloudflare Tunnel**: přihlásit tunel a přidat hostname, například `galerie.tvojedomena.cz`, se službou `http://localhost:8080`.
3. **Domains → Add domain** → stejný hostname → Send visitors to `tominice-galerie` → **Verify**.
4. V Cloudflare zapnout **Always Use HTTPS**.

Port `8800` (dashboard) do tunelu nikdy nedávat.

Bez domény jde adresu jen vyzkoušet: `cloudflared tunnel --url http://localhost:3000` dá náhodnou adresu, která se po restartu změní.

## 5. Ověřit, že data přežijí nové nasazení

Homedroid při **Redeploy** vyčistí celou složku nasazení (`git clean -fdx`). Server proto pod `/srv/` ukládá data vedle ní, do `/srv/tominice-galerie-data` (nastavit nic není potřeba).

Přidat v galerii hvězdičku, dát **Redeploy** a podívat se, jestli zůstala. Jinou složku jde určit proměnnou `GALLERY_DATA_DIR`.

Data: `gallery.db` (při ruční kopii souborů i `-wal` a `-shm`), `uploads/`, `secret.txt`.

## Záloha a obnova

Na telefonu zatím **nevyzkoušeno**.

Server si jednou týdně sám uloží zálohu: **Interní úložiště → Homedroid → Galerie-zalohy**, soubor `galerie-RRRR-MM-DD.tar.gz`. Ponechává posledních 5.

- Homedroid k tomu potřebuje v nastavení Androidu **Přístup ke všem souborům**. Po povolení restartuj nasazení. Bez něj záloha skončí uvnitř Homedroidu v `/srv/tominice-galerie-zalohy`.
- Obsah: databáze (`gallery.db`), `secret.txt` a obrázky (`uploads/`).
- Soubor obsahuje údaje účtů, nikomu ho neposílej.
- Kopie na stejném telefonu nepomůže při jeho ztrátě nebo poruše. Občas ji zkopíruj do počítače.

Obnova v **Terminálu** Homedroidu (místo `DATUM` dosaď datum ze jména souboru):

1. Zastavit nasazení.
2. Odložit současná data a rozbalit zálohu:

   ```
   mv /srv/tominice-galerie-data /srv/tominice-galerie-data-stara
   tar -xzf "/storage/emulated/0/Homedroid/Galerie-zalohy/galerie-DATUM.tar.gz" -C /srv
   ```

3. Spustit nasazení.

## Proměnné prostředí

| Proměnná | Význam | Výchozí |
| --- | --- | --- |
| `PORT` | port serveru | `3000` |
| `HOST` | rozhraní | `0.0.0.0` |
| `GALLERY_DATA_DIR` | databáze a obrázky | `./data` |
| `GALLERY_BACKUP_DIR` | kam ukládat týdenní zálohy | pod `/srv/` viz Záloha a obnova, jinde vypnuto |
| `GALLERY_ADMINS` | přezdívky správců oddělené čárkou; vidí nahlášené a smí smazat cizí klávesnici | nikdo |
| `GALLERY_HOST` | veřejný hostname, pokud zápisy končí chybou „Požadavek z cizí stránky“ | – |
| `GALLERY_IP_SALT` | sůl pro hash IP adres | vygeneruje se do `secret.txt` |

## Správce: nahlášené a mazání

1. V galerii si založ účet (nebo použij svůj). Až potom přidej v Homedroidu proměnnou `GALLERY_ADMINS` se svou přezdívkou a nasazení restartuj. Přezdívka, která ještě účet nemá, by šla zaregistrovat někým cizím.
2. V **Profilu** pak uvidíš oddíl **Nahlášené**: klávesnici buď necháš (*Nechat, vyřízeno*), nebo smažeš. Smazat jde i z detailu kterékoli klávesnice.
3. Bez proměnné nahlášení dál přicházejí a ukládají se, jen je nikdo nevidí. E-mail galerie neposílá, občas se podívej.

Připravené styly účtu `tomovnice` se po smazání při dalším startu vrátí.

## Účet a obnova hesla

E-mail se nepoužívá. Obnova hesla je jen přes 23znakový kód, který se ukáže při registraci.
Připravené styly patří účtu `tomovnice`, do kterého se nedá přihlásit.
