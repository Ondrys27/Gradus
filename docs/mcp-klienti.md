# Klienti MCP a okno „Propoj Gradus se svou AI“ (38.2)

Co jsme o jednotlivých službách ověřili, kdy a podle čeho, a proč je okno nabízí nebo nenabízí.
Návody jsou data v `src/features/mcp/connect/clients/<služba>.ts` (kroky, obrázek kroku, přímý odkaz,
instalační odkaz), texty v `mcp.clients.<služba>.*`. Nová služba = nový soubor, řádek v `AI_CLIENT_KEYS`
a řádek sem.

**Co náš server umí** (`/api/mcp`, ověřeno v kódu 2. 1. 2027, `src/features/mcp/oauth.ts`): Streamable HTTP
bez stavu, výzva 401 s `WWW-Authenticate: Bearer resource_metadata=…`, metadata chráněného zdroje (RFC 9728)
na `/.well-known/oauth-protected-resource/api/mcp` i v kořeni, metadata autorizačního serveru (RFC 8414),
dynamická registrace klientů (RFC 7591, jen veřejní klienti, bez `client_secret`), dokumenty metadat klienta
(CIMD, `client_id_metadata_document_supported: true`), `token_endpoint_auth_methods_supported: ["none"]`,
PKCE S256, přesměrování https nebo loopback (`localhost`, `127.0.0.1`, `[::1]`) na libovolném portu,
obnovovací tokeny s rotací (opakované použití po víc než 60 s zruší připojení), jen port 443 na produkci.

| Služba | V okně | Ověřeno | Zdroj | Co nefunguje / poznámky |
|---|---|---|---|---|
| **Claude** (claude.ai, aplikace pro počítač, telefon, Claude Code) | ano, první dlaždice | **Ověřeno proti našemu serveru** (konektor Gradus v claude.ai běží v produkci od 28.8; přidání, souhlas, nástroje i obnovení tokenu). Telefon konektor nepřidá, jen používá přidaný jinde. Claude Code: `claude mcp add --transport http gradus <adresa>` a `/mcp` → Authenticate. | claude.com/docs/connectors/custom/add-unlisted, …/building/authentication, support.claude.com/en/articles/11175166, code.claude.com/docs/en/mcp (bez data, čteno 2. 1. 2027) | Server musí být na portu 443 a vracet 401 s `resource_metadata` (máme). Claude Free: jeden vlastní konektor. Konektor nejde upravit, jen odebrat a přidat znovu. Okno používá dokumentovaný odkaz s předvyplněným názvem a adresou: `claude.ai/customize/connectors?modal=add-custom-connector&connectorName=…&connectorUrl=…`. |
| **ChatGPT** | ano, se štítkem „Business a Enterprise“ | **Podle dokumentace**, ne end-to-end: nemáme účet Business. Vlastní servery MCP s OAuth (DCR nebo CIMD) jen na webu chatgpt.com → Pluginy → Přidat vlastní server MCP; telefon jen používá. Náš server splňuje, co ChatGPT chce (DCR, CIMD, `offline_access` přes obnovovací tokeny). | help.openai.com/en/articles/12584461 (aktualizováno 1. 1. 2027), developers.openai.com/api/docs/guides/custom-mcp-server | Jen tarify Business a Enterprise / Edu (v Business přidává správce). Režim pro vývojáře už není potřeba. Zápisy ChatGPT vždy potvrzuje; nástroje bez `readOnlyHint` bere jako zápis. Jakmile bude účet Business po ruce, vyzkoušet a sem zapsat. |
| **Mistral Le Chat** | ano | **Podle dokumentace**, ne end-to-end. Vlastní konektor MCP: Konektory → Přidat konektor → Custom MCP Connector; OAuth 2.1 s DCR pozná sám z adresy. | docs.mistral.ai/le-chat/knowledge-integrations/connectors/mcp-connectors (© 2026, bez data) | Přidává správce účtu (osobní účet je sám sobě správcem). Neumí dynamické změny seznamu nástrojů, resources ani prompty (my je nepoužíváme). Přesměrovací adresu Mistral nezveřejňuje, spoléhá se na DCR (máme). |
| **Cursor** | ano, se štítkem „V počítači“ | **Podle dokumentace**, ne end-to-end. Vzdálený server s OAuth (PKCE, DCR jako veřejný klient), instalační odkaz `cursor://anysphere.cursor-deeplink/mcp/install?name=gradus&config=<base64 {"url": …}>`. | cursor.com/docs/mcp/install-links (přesměrovává na docs.grok.com/build/agents-window/mcp/install-links, bez data) | Dokumentace Cursoru se 2. 1. 2027 přesměrovává na docs.grok.com a mluví o „Grok Build“; schéma odkazu `cursor://` platí dál. Fórum hlásí případy, kdy se odkaz otevřel bez dialogu instalace; ruční cesta je `.cursor/mcp.json` s polem `url` (v návodu). |
| **VS Code / GitHub Copilot** | ne (v „Jiná“) | Podle dokumentace funguje: `mcp.json` s `type: "http"`, OAuth automaticky (CIMD `vscode.dev/oauth/client-metadata.json`, jinak DCR), odkaz `vscode:mcp/install?<json>`. | code.visualstudio.com/docs/agents/reference/mcp-configuration (15. 12. 2026) | Vývojářský nástroj, cílová skupina ho nepoužívá; dlaždice by jen přidávala volby. Zmíněný v poznámce „Jiná“. |
| **Zed**, **Raycast AI** (Pro), **Grok** | ne (v „Jiná“) | Podle dokumentace umí vzdálený server s OAuth (Zed: Add Remote Server; Raycast: Install MCP Server, OAuth Dynamic; Grok: grok.com/connectors → Custom). | zed.dev/docs/ai/mcp, manual.raycast.com/ai/model-context-protocol, docs.grok.com/grok/connectors.md (bez data) | Grok mechaniku OAuth (DCR, přesměrování) nedokumentuje. Malé publikum; v poznámce „Jiná“. |
| **Perplexity** | ne | Podle dokumentace umí vzdálené konektory s OAuth (web, Mac, CLI; placené tarify). | perplexity.ai/help-center/en/articles/13915507 (bez data) | Komunita hlásí, že DCR veřejného klienta bez `client_secret` selže („did not return a client_secret“); náš server `client_secret` nevydává. Dokud to neověříme, nenabízíme a v poznámce „Jiná“ ho neuvádíme. |
| **Google Gemini** | ne | Podle dokumentace jde vlastní aplikace MCP přidat jen na webu gemini.google.com (Nastavení → Připojené aplikace → Vlastní aplikace), s DCR. | support.google.com/gemini/answer/17209137, developers.google.com/connected-apps/mcp/oauth (bez data) | Jen USA, osobní účet Google, 18+, anglicky. Google chce obnovovací tokeny **bez rotace** pro trvalé propojení; náš server je rotuje, takže by propojení po čase vypadlo. Nenabízíme, dokud se to nezmění na jedné ze stran. |
| **Microsoft Copilot** | ne | Koncový uživatel vlastní server MCP nepřidá: jen správce M365 v admin centru (Connectors → Connect to MCP server) s předregistrovaným klientem Entra (bez DCR). Spotřebitelský Copilot MCP nemá. | learn.microsoft.com/…/set-up-custom-federated-connectors (28. 10. 2026) | Není pro naše uživatele; kdo má M365 Copilot, ať požádá správce (adresa serveru v Nastavení → Propojené aplikace). |

## Co z toho plyne pro náš server

- Držet 401 s `resource_metadata`, PKCE S256, DCR i CIMD, obnovovací tokeny; nic z toho neměnit bez
  kontroly proti tabulce výš.
- Rotace obnovovacích tokenů je správně pro veřejné klienty (Claude), ale vylučuje Gemini. Kdyby byl Gemini
  důležitý, šlo by rotaci vypnout jen pro klienty, kteří se tak identifikují, nebo nechat starý token
  platit déle; zatím ne.
- Perplexity by potřebovalo `client_secret` při registraci důvěrného klienta; zvážit, až bude poptávka.

## Jak ověřovat novou službu

1. Najít oficiální dokumentaci: umí vzdálený server MCP (Streamable HTTP) s OAuth bez klíče? Na jakých
   zařízeních přidává, na jakých jen používá? Tarify?
2. Projít proti našemu serveru: přidat `https://<doména>/api/mcp`, projít souhlas, zavolat `whoami`,
   počkat na obnovení tokenu (hodina).
3. Zapsat sem řádek (datum, zdroj, co nefunguje), přidat soubor do `clients/`, texty do `mcp.clients.<klíč>`
   v obou jazycích, klíč do `AI_CLIENT_KEYS`.
