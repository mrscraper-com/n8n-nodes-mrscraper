# n8n-nodes-mrscraper

![MrScraper](./mrscraper.jpeg)

Use the seven MrScraper services in n8n to retrieve page HTML, Markdown, screenshots, brand details, structured JSON, web search results, and account status.

## Overview

Services share their upstream API with the MrScraper CLI and SDKs. This integration organizes them into n8n resources, stores authentication in credentials, and returns results as n8n items.

| Resource    | Operation                           | Description                                                                                                                      |
| ----------- | ----------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| Scraper API | [Scrape HTML](#scrape-html)         | Retrieve the raw HTML of a page. Browser rendering is optional.                                                                  |
| Scraper API | [Scrape Markdown](#scrape-markdown) | Retrieve a page as clean Markdown. Browser rendering is optional.                                                                |
| Scraper API | [Get Screenshot](#get-screenshot)   | Capture a base64 PNG screenshot of the full page, the first viewport, or a custom viewport. Browser rendering is always enabled. |
| Scraper API | [Scrape Brand](#scrape-brand)       | Extract a website's colors, typography, logos, and social links as JSON.                                                         |
| Scraper API | [Scrape JSON](#scrape-json)         | Extract structured JSON from a page using a natural-language prompt.                                                             |
| Discovery   | [Web Search](#web-search)           | Search the web and return ranked results with titles, URLs, descriptions, and sources.                                           |
| Account     | [Get Status](#get-status)           | Return the raw account status API response without summarizing, redacting body fields, or adding calculated fields.              |

## Installation

Install `n8n-nodes-mrscraper` through **Settings > Community Nodes** in your n8n instance. See the [community node installation guide](https://docs.n8n.io/integrations/community-nodes/installation/) for installation methods and requirements.

For local development with this repository, see [Development](#development).

Package 7.0.1 supports node versions 3 and 4. Existing workflows keep node v3, including **Options > Screenshot** for Scrape Markdown and saved `options.screenshot` values. New nodes use v4, where Scrape Markdown always sends `screenshot=false` and the Screenshot option is hidden. Use **Get Screenshot** when you need a screenshot on v4. The configuration below describes v4.

## Authentication

1. Obtain an API token from [the MrScraper app](https://app.mrscraper.com/api-tokens).
2. Create a **MrScraper API** credential in n8n.
3. Paste the token into **API Token** and select that credential in your MrScraper node.

The saved credential supplies `Authorization: Bearer <token>` and `x-api-token` headers. Tokens are not sent in the request URL. Store the token in the credential rather than in workflow fields or Code nodes.

## Quick start

1. Add a **Manual Trigger** and connect it to a **MrScraper** node.
2. Select your **MrScraper API** credential.
3. Set **Resource** to **Scraper API** and **Operation** to **Scrape HTML**.
4. Enter `https://example.com` in **URL**.
5. Leave **Browser Rendering** at **None**, **Warm Start** off, and **Geo Code** blank.
6. Execute the node. Read the HTML using `{{ $json.html }}` in a following node.

Replace the example target with your page. Live scraping and search calls consume account quota. Response examples below illustrate selected fields; content and arrays are abbreviated, and actual responses can include additional fields.

## Shared page controls

Scrape HTML, Scrape Markdown, Get Screenshot, and Scrape JSON share the following controls. Scrape Brand, Web Search, and Get Status have separate inputs described below.

### Main configuration

| Field    | HTTP field | Type   | Default  | Description                                                       |
| -------- | ---------- | ------ | -------- | ----------------------------------------------------------------- |
| URL      | `url`      | String | Required | Absolute HTTP or HTTPS URL of the page to process.                |
| Geo Code | `geoCode`  | String | Omitted  | Two-letter country code to load the page from, sent in lowercase. |

**Geo Code is a regular field outside Options.** For example, `ID` sends `id`. Leaving it blank uses the API's default location, which is the United States.

### Options

Add these through **Options > Add Option**:

| Field             | HTTP field        | Type    | Default sent | Operations                                   | Description                                                                                                                                                                                                                                                                                                                                            |
| ----------------- | ----------------- | ------- | ------------ | -------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Timeout           | `timeout`         | Integer | `300`        | All four                                     | Maximum seconds to wait for the page to fully load before the request times out. Increase for slow or complex pages.                                                                                                                                                                                                                                   |
| Wait for Selector | `waitForSelector` | String  | Omitted      | All four                                     | Pause until a specific CSS selector or text appears on the page. Useful for content that loads asynchronously after the initial page load. Requires a rendered page. Setting this parameter automatically forces browserRendering to true.                                                                                                             |
| Max Age           | `maxAge`          | Integer | `0`          | All four                                     | Return a cached result of the same request when it is newer than the selected age. Set to 0 to always fetch fresh results. A cached result costs the same tokens as the original scrape.                                                                                                                                                               |
| Max Retries       | `maxRetries`      | Integer | Omitted      | All four                                     | Maximum number of retries, as a non-negative integer. Omit this parameter for no limit.                                                                                                                                                                                                                                                                 |
| Token Cap         | `tokenCap`        | Integer | Omitted      | All four                                     | Maximum total tokens the scrape and its retries can use. Automatic retries are bounded by this cap, so the total tokens for a single run stay at or below the value you set. Omit for no limit.                                                                                                                                                        |
| Cookies           | `cookies`         | String  | Omitted      | Scrape HTML, Scrape Markdown, Get Screenshot | Cookies to send to the target site, as name=value pairs separated by semicolons (URL-encoded), for pages behind a login session. The gateway sends them as the Cookie header and never forwards the parameter itself. A standard Cookie request header works too; this parameter wins when both are sent. Requests with cookies skip the result cache. |

In this node:

- **Timeout** accepts 1 to 330 seconds. The HTTP request allows 30 additional seconds, so a value of `120` gives the transport 150 seconds.
- **Wait for Selector** accepts up to 500 characters. Leave it blank to omit it.
- **Max Age** accepts 0 to 604800000 milliseconds (seven days). For example, `86400000` accepts results up to one day old.
- **Max Retries** is omitted until you add the option. Adding it inserts `3`, which you can change; `0` disables retries. Remove the option for no limit.
- **Token Cap** is omitted until you add the option. It accepts a whole number of at least 1. Adding it inserts `20`, which you can change. Remove the option for no limit.
- **Cookies** is masked in the editor. The node trims the value, omits it when blank, and sends it as the last query field. n8n URL-encodes it, so `cookie_name=value` is sent as `cookies=cookie_name%3Dvalue`. Unlike the API token, which stays in the credential, a Cookies value is saved with the workflow and appears in execution data, so supply it through an expression that reads it from a secured source.

Every page request sends `saveResult=true`, so results are always saved to the dashboard. There is no Save Result toggle.

### Loading controls

HTML, Markdown, and JSON extraction also support these controls:

| Field             | Location           | HTTP field         | Type                | Default        | Description                                                                                                                                                                                      |
| ----------------- | ------------------ | ------------------ | ------------------- | -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Browser Rendering | Main configuration | `browserRendering` | True / False / None | None (omitted) | Whether to load the page in a browser: true enables it, false disables it unless required. Omit to try without a browser first and switch automatically if blocked. waitForSelector forces true. |
| Warm Start        | Main configuration | `warmStart`        | Boolean             | `false`        | Warm up session before going directly to the target URL.                                                                                                                                         |
| Block Resources   | Options            | `blockResources`   | Boolean             | `false`        | Block images, fonts, and stylesheets from loading. Speeds up scraping and reduces bandwidth usage.                                                                                               |

Browser Rendering **None** omits `browserRendering` from the request. Setting **Wait for Selector**, or turning on **Screenshot** in Scrape HTML, sends `browserRendering=true` even when Browser Rendering is False or None.

Get Screenshot always sends `browserRendering=true` and has no Browser Rendering, Warm Start, or Block Resources input.

## Scraper API

Select **Resource > Scraper API** for the five operations below. All use `https://api.mrscraper.com/`.

### Scrape HTML

Retrieve the raw HTML of a page. Browser rendering is optional.

**Configuration details**

Fields marked **Main configuration** appear directly in the node. Fields marked **Options** are added through **Options > Add Option**. Defaults describe what this n8n node sends.

| Field             | Location           | HTTP field         | Type                | Default                  | Description                                                                                                                                                                                                                                                                                                                                            |
| ----------------- | ------------------ | ------------------ | ------------------- | ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| URL               | Main configuration | `url`              | String              | Required                 | Absolute HTTP or HTTPS URL of the page to process.                                                                                                                                                                                                                                                                                                     |
| Browser Rendering | Main configuration | `browserRendering` | True / False / None | None (omitted)           | Whether to load the page in a browser: true enables it, false disables it unless required. Omit to try without a browser first and switch automatically if blocked. waitForSelector forces true.                                                                                                                                                       |
| Timeout           | Options            | `timeout`          | Integer             | `300`                    | Maximum seconds to wait for the page to fully load before the request times out. Increase for slow or complex pages.                                                                                                                                                                                                                                   |
| Warm Start        | Main configuration | `warmStart`        | Boolean             | `false`                  | Warm up session before going directly to the target URL.                                                                                                                                                                                                                                                                                               |
| Block Resources   | Options            | `blockResources`   | Boolean             | `false`                  | Block images, fonts, and stylesheets from loading. Speeds up scraping and reduces bandwidth usage.                                                                                                                                                                                                                                                     |
| Wait for Selector | Options            | `waitForSelector`  | String              | Omitted                  | Pause until a specific CSS selector or text appears on the page. Useful for content that loads asynchronously after the initial page load. Requires a rendered page. Setting this parameter automatically forces browserRendering to true.                                                                                                             |
| Geo Code          | Main configuration | `geoCode`          | String              | Omitted                  | Two-letter country code to load the page from, sent in lowercase.                                                                                                                                                                                                                                                                                      |
| Max Age           | Options            | `maxAge`           | Integer             | `0`                      | Return a cached result of the same request when it is newer than the selected age. Set to 0 to always fetch fresh results. A cached result costs the same tokens as the original scrape.                                                                                                                                                               |
| Max Retries       | Options            | `maxRetries`       | Integer             | Omitted; `3` when added  | Maximum number of retries, as a non-negative integer. Omit this parameter for no limit.                                                                                                                                                                                                                                                                 |
| Screenshot        | Options            | `screenshot`       | Boolean             | `false`                  | Capture a screenshot too (forces browser rendering). Set to true to include a screenshot, or false (default) for none.                                                                                                                                                                                                                                 |
| Token Cap         | Options            | `tokenCap`         | Integer             | Omitted; `20` when added | Maximum total tokens the scrape and its retries can use. Automatic retries are bounded by this cap, so the total tokens for a single run stay at or below the value you set. Omit for no limit.                                                                                                                                                        |
| Cookies           | Options            | `cookies`          | String              | Omitted                  | Cookies to send to the target site, as name=value pairs separated by semicolons (URL-encoded), for pages behind a login session. The gateway sends them as the Cookie header and never forwards the parameter itself. A standard Cookie request header works too; this parameter wins when both are sent. Requests with cookies skip the result cache. |

The request uses GET with these query fields, in this order: `url`, `html=true`, `markdown=false`, `browserRendering`, `timeout`, `warmStart`, `blockResources`, `waitForSelector`, `geoCode`, `saveResult=true`, `tokenCap`, `maxAge`, `maxRetries`, `screenshot`, and `cookies`. Browser Rendering, Wait for Selector, Geo Code, Token Cap, Max Retries, and Cookies are sent only when set. Screenshot is always sent as `true` or `false`; `true` also sends `browserRendering=true`.

**Example configuration**

| Field                       | Value                 |
| --------------------------- | --------------------- |
| URL                         | `https://example.com` |
| Browser Rendering           | True                  |
| Warm Start                  | On                    |
| Options > Wait for Selector | `body`                |
| Options > Timeout           | `120`                 |
| Options > Token Cap         | `20`                  |
| Options > Cookies           | `cookie_name=value`   |

**Request**

```text
GET https://api.mrscraper.com/?url=https%3A%2F%2Fexample.com&html=true&markdown=false&browserRendering=true&timeout=120&warmStart=true&blockResources=false&waitForSelector=body&saveResult=true&tokenCap=20&maxAge=0&screenshot=false&cookies=cookie_name%3Dvalue
```

**Output**

The node wraps the response body in `html`:

```json
{
	"html": "<html><body>Example page content...</body></html>"
}
```

Use `{{ $json.html }}` in a following node, or connect an **HTML** node to extract elements. With **Screenshot** on, the API returns JSON containing `html` and a base64 `screenshot`, and the node places that JSON text in `html`. Read the parts with `{{ JSON.parse($json.html).html }}` and `{{ JSON.parse($json.html).screenshot }}`.

### Scrape Markdown

Retrieve a page as clean Markdown. Browser rendering is optional.

On node v3, **Options > Screenshot** remains available as a boolean (default `false`) and its value is sent as `screenshot`. Node v4 always sends `screenshot=false`.

**Configuration details**

Fields marked **Main configuration** appear directly in the node. Fields marked **Options** are added through **Options > Add Option**. Defaults describe what this n8n node sends.

| Field             | Location           | HTTP field         | Type                | Default                  | Description                                                                                                                                                                                                                                                                                                                                            |
| ----------------- | ------------------ | ------------------ | ------------------- | ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| URL               | Main configuration | `url`              | String              | Required                 | Absolute HTTP or HTTPS URL of the page to process.                                                                                                                                                                                                                                                                                                     |
| Browser Rendering | Main configuration | `browserRendering` | True / False / None | None (omitted)           | Whether to load the page in a browser: true enables it, false disables it unless required. Omit to try without a browser first and switch automatically if blocked. waitForSelector forces true.                                                                                                                                                       |
| Timeout           | Options            | `timeout`          | Integer             | `300`                    | Maximum seconds to wait for the page to fully load before the request times out. Increase for slow or complex pages.                                                                                                                                                                                                                                   |
| Warm Start        | Main configuration | `warmStart`        | Boolean             | `false`                  | Warm up session before going directly to the target URL.                                                                                                                                                                                                                                                                                               |
| Block Resources   | Options            | `blockResources`   | Boolean             | `false`                  | Block images, fonts, and stylesheets from loading. Speeds up scraping and reduces bandwidth usage.                                                                                                                                                                                                                                                     |
| Wait for Selector | Options            | `waitForSelector`  | String              | Omitted                  | Pause until a specific CSS selector or text appears on the page. Useful for content that loads asynchronously after the initial page load. Requires a rendered page. Setting this parameter automatically forces browserRendering to true.                                                                                                             |
| Geo Code          | Main configuration | `geoCode`          | String              | Omitted                  | Two-letter country code to load the page from, sent in lowercase.                                                                                                                                                                                                                                                                                      |
| Max Age           | Options            | `maxAge`           | Integer             | `0`                      | Return a cached result of the same request when it is newer than the selected age. Set to 0 to always fetch fresh results. A cached result costs the same tokens as the original scrape.                                                                                                                                                               |
| Max Retries       | Options            | `maxRetries`       | Integer             | Omitted; `3` when added  | Maximum number of retries, as a non-negative integer. Omit this parameter for no limit.                                                                                                                                                                                                                                                                 |
| Token Cap         | Options            | `tokenCap`         | Integer             | Omitted; `20` when added | Maximum total tokens the scrape and its retries can use. Automatic retries are bounded by this cap, so the total tokens for a single run stay at or below the value you set. Omit for no limit.                                                                                                                                                        |
| Cookies           | Options            | `cookies`          | String              | Omitted                  | Cookies to send to the target site, as name=value pairs separated by semicolons (URL-encoded), for pages behind a login session. The gateway sends them as the Cookie header and never forwards the parameter itself. A standard Cookie request header works too; this parameter wins when both are sent. Requests with cookies skip the result cache. |

The request uses GET with these query fields, in this order: `url`, `markdown=true`, `html=false`, `screenshot=false`, `browserRendering`, `timeout`, `warmStart`, `blockResources`, `waitForSelector`, `geoCode`, `saveResult=true`, `tokenCap`, `maxAge`, `maxRetries`, and `cookies`. Browser Rendering, Wait for Selector, Geo Code, Token Cap, Max Retries, and Cookies are sent only when set.

**Example configuration**

| Field               | Value                 |
| ------------------- | --------------------- |
| URL                 | `https://example.com` |
| Warm Start          | On                    |
| Options > Max Age   | `86400000`            |
| Options > Token Cap | `20`                  |
| Options > Cookies   | `cookie_name=value`   |

**Request**

```text
GET https://api.mrscraper.com/?url=https%3A%2F%2Fexample.com&markdown=true&html=false&screenshot=false&timeout=300&warmStart=true&blockResources=false&saveResult=true&tokenCap=20&maxAge=86400000&cookies=cookie_name%3Dvalue
```

**Output**

```json
{
	"markdown": "# Example page\n\nExample Markdown content..."
}
```

Use `{{ $json.markdown }}` in a following node.

### Get Screenshot

Capture a base64 PNG screenshot of the full page, the first viewport, or a custom viewport. Browser rendering is always enabled.

**Configuration details**

Fields marked **Main configuration** appear directly in the node. Fields marked **Options** are added through **Options > Add Option**. Defaults describe what this n8n node sends.

| Field             | Location           | HTTP field        | Type    | Default                  | Description                                                                                                                                                                                                                                                                                                                                            |
| ----------------- | ------------------ | ----------------- | ------- | ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| URL               | Main configuration | `url`             | String  | Required                 | Absolute HTTP or HTTPS URL of the page to process.                                                                                                                                                                                                                                                                                                     |
| Screenshot Mode   | Main configuration | `screenshot`      | String  | `full`                   | full (default) captures the entire scroll height, top captures the first viewport, or a custom size WIDTHxHEIGHT with optional -ZOOM, e.g. 1280x800 or 1920x1080-75. Width/height 100 to 3840, zoom 25 to 300.                                                                                                                                         |
| Timeout           | Options            | `timeout`         | Integer | `300`                    | Maximum seconds to wait for the page to fully load before the request times out. Increase for slow or complex pages.                                                                                                                                                                                                                                   |
| Wait for Selector | Options            | `waitForSelector` | String  | Omitted                  | Pause until a specific CSS selector or text appears on the page. Useful for content that loads asynchronously after the initial page load. Requires a rendered page. Setting this parameter automatically forces browserRendering to true.                                                                                                             |
| Geo Code          | Main configuration | `geoCode`         | String  | Omitted                  | Two-letter country code to load the page from, sent in lowercase.                                                                                                                                                                                                                                                                                      |
| Max Age           | Options            | `maxAge`          | Integer | `0`                      | Return a cached result of the same request when it is newer than the selected age. Set to 0 to always fetch fresh results. A cached result costs the same tokens as the original scrape.                                                                                                                                                               |
| Max Retries       | Options            | `maxRetries`      | Integer | Omitted; `3` when added  | Maximum number of retries, as a non-negative integer. Omit this parameter for no limit.                                                                                                                                                                                                                                                                 |
| Token Cap         | Options            | `tokenCap`        | Integer | Omitted; `20` when added | Maximum total tokens the scrape and its retries can use. Automatic retries are bounded by this cap, so the total tokens for a single run stay at or below the value you set. Omit for no limit.                                                                                                                                                        |
| Cookies           | Options            | `cookies`         | String  | Omitted                  | Cookies to send to the target site, as name=value pairs separated by semicolons (URL-encoded), for pages behind a login session. The gateway sends them as the Cookie header and never forwards the parameter itself. A standard Cookie request header works too; this parameter wins when both are sent. Requests with cookies skip the result cache. |

| Screenshot Mode | Meaning                                                                   |
| --------------- | ------------------------------------------------------------------------- |
| `full`          | Capture the entire scrollable page. This is the default.                  |
| `top`           | Capture the first viewport.                                               |
| `1280x800`      | Capture a custom viewport. Width and height must each be 100–3840 pixels. |
| `1920x1080-75`  | Capture a custom viewport with zoom. Zoom must be 25–300 percent.         |

A blank Screenshot Mode sends `full`. The request uses GET with these query fields, in this order: `url`, `screenshot`, `html=false`, `markdown=false`, `browserRendering=true`, `timeout`, `waitForSelector`, `geoCode`, `saveResult=true`, `tokenCap`, `maxAge`, `maxRetries`, and `cookies`. Wait for Selector, Geo Code, Token Cap, Max Retries, and Cookies are sent only when set. The API can still include HTML in its response.

**Example configuration**

| Field               | Value                 |
| ------------------- | --------------------- |
| URL                 | `https://example.com` |
| Screenshot Mode     | `top`                 |
| Options > Timeout   | `120`                 |
| Options > Token Cap | `20`                  |
| Options > Cookies   | `cookie_name=value`   |

**Request**

```text
GET https://api.mrscraper.com/?url=https%3A%2F%2Fexample.com&screenshot=top&html=false&markdown=false&browserRendering=true&timeout=120&saveResult=true&tokenCap=20&maxAge=0&cookies=cookie_name%3Dvalue
```

**Output**

```json
{
	"html": "<html>...</html>",
	"screenshot": "BASE64_PNG_DATA"
}
```

Read `{{ $json.screenshot }}`. This is base64 text, not an n8n binary attachment; convert it before passing it to a node that requires a file.

### Scrape Brand

Extract a website's colors, typography, logos, and social links as JSON.

**Configuration details**

Fields marked **Main configuration** appear directly in the node. Fields marked **Options** are added through **Options > Add Option**. Defaults describe what this n8n node sends.

| Field | Location           | HTTP field | Type   | Default  | Description                                                                       |
| ----- | ------------------ | ---------- | ------ | -------- | --------------------------------------------------------------------------------- |
| URL   | Main configuration | `url`      | String | Required | Absolute HTTP or HTTPS URL of the page to process, such as `https://example.com`. |

Only URL is accepted. Shared page and loading controls are not available.

The request uses GET with `action=brand-scraping`, `bundle=none`, and the URL. The action is fixed and is not an input field.

**Example:** choose **Scrape Brand** and set **URL** to `https://example.com`.

**Output**

```json
{
	"data": {
		"job_id": "JOB_ID",
		"status": "succeeded",
		"url": "https://example.com",
		"final_url": "https://example.com",
		"brand": {
			"name": "Example brand",
			"colors": { "background": "#ffffff", "text": "#222222" },
			"typography": { "body": { "font_family": "Example font" } }
		},
		"error": null,
		"bundle_url": null
	},
	"message": "Example response"
}
```

Use `{{ $json.data.brand }}` for brand details and `{{ $json.data.job_id }}` for the job ID.

### Scrape JSON

Extract structured JSON from a page using a natural-language prompt.

**Configuration details**

Fields marked **Main configuration** appear directly in the node. Fields marked **Options** are added through **Options > Add Option**. Defaults describe what this n8n node sends.

| Field             | Location           | HTTP field         | Type                | Default                                     | Description                                                                                                                                                                                                                                |
| ----------------- | ------------------ | ------------------ | ------------------- | ------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| URL               | Main configuration | `url`              | String              | Required                                    | Absolute HTTP or HTTPS URL of the page to process.                                                                                                                                                                                         |
| Prompt            | Main configuration | `prompt`           | String              | `Extract all data as complete as possible.` | Describe the data shape you want back (e.g. fields like title, price, rating). This prompt only parses the scraped content. It cannot instruct the scraper flow itself.                                                                    |
| Return HTML       | Options            | `html`             | Boolean             | `true`                                      | Whether to include the page HTML in the response.                                                                                                                                                                                          |
| Browser Rendering | Main configuration | `browserRendering` | True / False / None | None (omitted)                              | Whether to load the page in a browser: true enables it, false disables it unless required. Omit to try without a browser first and switch automatically if blocked. waitForSelector forces true.                                           |
| Timeout           | Options            | `timeout`          | Integer             | `300`                                       | Maximum seconds to wait for the page to fully load before the request times out. Increase for slow or complex pages.                                                                                                                       |
| Warm Start        | Main configuration | `warmStart`        | Boolean             | `false`                                     | Warm up session before going directly to the target URL.                                                                                                                                                                                   |
| Block Resources   | Options            | `blockResources`   | Boolean             | `false`                                     | Block images, fonts, and stylesheets from loading. Speeds up scraping and reduces bandwidth usage.                                                                                                                                         |
| Wait for Selector | Options            | `waitForSelector`  | String              | Omitted                                     | Pause until a specific CSS selector or text appears on the page. Useful for content that loads asynchronously after the initial page load. Requires a rendered page. Setting this parameter automatically forces browserRendering to true. |
| Geo Code          | Main configuration | `geoCode`          | String              | Omitted                                     | Two-letter country code to load the page from, sent in lowercase.                                                                                                                                                                          |
| Max Age           | Options            | `maxAge`           | Integer             | `0`                                         | Return a cached result of the same request when it is newer than the selected age. Set to 0 to always fetch fresh results. A cached result costs the same tokens as the original scrape.                                                   |
| Max Retries       | Options            | `maxRetries`       | Integer             | Omitted; `3` when added                     | Maximum number of retries, as a non-negative integer. Omit this parameter for no limit.                                                                                                                                                     |
| Screenshot        | Options            | `screenshot`       | Boolean             | `false`                                     | Whether to include a base64 screenshot in the response.                                                                                                                                                                                    |
| Token Cap         | Options            | `tokenCap`         | Integer             | Omitted; `20` when added                    | Maximum total tokens the scrape and its retries can use. Automatic retries are bounded by this cap, so the total tokens for a single run stay at or below the value you set. Omit for no limit.                                            |

Prompt must not be empty. The node also offers **Expected Output Schema** in the main configuration: optional valid JSON describing the expected output. The node appends `Json Schema:` and the serialized schema to Prompt; it does not send a separate schema parameter, and invalid JSON fails before the request.

The request uses GET with these query fields, in this order: `url`, `prompt`, `agent=general`, `html`, `browserRendering`, `timeout`, `warmStart`, `blockResources`, `waitForSelector`, `geoCode`, `saveResult=true`, `tokenCap`, `maxAge`, `maxRetries`, and `screenshot`. Browser Rendering, Wait for Selector, Geo Code, Token Cap, and Max Retries are sent only when set; Screenshot does not change Browser Rendering. When the encoded GET URL exceeds 8,000 characters, the node switches to POST with only `url`, `prompt`, and `agent` in a JSON body; every other field, including `tokenCap`, stays in the query string in the same order.

**Example configuration**

| Field                 | Value                                               |
| --------------------- | --------------------------------------------------- |
| URL                   | `https://example.com`                               |
| Prompt                | `Extract the first two items with title and price.` |
| Browser Rendering     | True                                                |
| Options > Return HTML | Off                                                 |
| Options > Token Cap   | `20`                                                |

**Request**

```text
GET https://api.mrscraper.com/?url=https%3A%2F%2Fexample.com&prompt=Extract%20the%20first%20two%20items%20with%20title%20and%20price.&agent=general&html=false&browserRendering=true&timeout=300&warmStart=false&blockResources=false&saveResult=true&tokenCap=20&maxAge=0&screenshot=false
```

**Output**

```json
{
	"success": true,
	"data": [{ "title": "Example item", "price": "10.00" }],
	"thread_id": "THREAD_ID",
	"token_usage": 1,
	"html": "",
	"markdown": "",
	"screenshot": "",
	"status": "Results ready",
	"error": "",
	"runtime": 1.23,
	"cookies": []
}
```

Extracted results are in `{{ $json.data }}` and follow the requested schema. Use **Split Out** on `data` when it is an array and you need one n8n item per result. Response metadata can include `thread_id`, `token_usage`, `status`, `error`, `runtime`, and `cookies`.

## Discovery

### Web Search

Search the web and return ranked results with titles, URLs, descriptions, and sources.

Select **Resource > Discovery** and **Operation > Web Search**.

| Field             | HTTP field   | Type    | Default  | Description                                                                                       |
| ----------------- | ------------ | ------- | -------- | ------------------------------------------------------------------------------------------------- |
| Search Query      | `query`      | String  | Required | Search query text, trimmed before sending, containing 1 to 1000 characters.                       |
| Country           | `country`    | String  | Omitted  | Two-letter country code to search from, sent in lowercase.                                        |
| Number of Results | `numResults` | Integer | `10`     | Number of search results to request, as an integer from 10 to 100. Fewer results may be returned. |

The request uses GET `https://api.mrscraper.com/` with these query fields, in this order: `action=websearch`, `query`, `country`, and `numResults`. Country is omitted when blank; the API default is the United States. The transport timeout is fixed at 120 seconds.

**Example:** set **Search Query** to `site:example.com documentation`, **Country** to `id`, and **Number of Results** to `20`.

**Request**

```text
GET https://api.mrscraper.com/?action=websearch&query=site%3Aexample.com%20documentation&country=id&numResults=20
```

**Output**

```json
{
	"success": true,
	"message": "Example response",
	"data": [
		{
			"rank": 1,
			"title": "Example result",
			"url": "https://example.com",
			"description": "Example result description.",
			"source": "example.com"
		}
	],
	"tokenUsage": 1
}
```

Use **Split Out** on `data`, connect a second MrScraper node, choose **Scrape HTML** or **Scrape Markdown**, and map the resulting URL field into **URL**. Inspect the Split Out output to choose the correct expression.

## Account

### Get Status

Return the raw account status API response without summarizing, redacting body fields, or adding calculated fields.

Select **Resource > Account** and **Operation > Get Status**, choose your credential, and execute. There are no operation-specific input fields.

The request uses GET `https://api.app.mrscraper.com/api/v1/subscription-accounts`. The transport timeout is fixed at 600 seconds.

**Output**

```json
{
	"message": "Example response",
	"data": {
		"id": "ACCOUNT_ID",
		"tokenLimit": 100000,
		"tokenUsage": 2500,
		"stripeStatus": "active",
		"user": {
			"name": "Example user",
			"email": "user@example.com",
			"isVerified": true
		},
		"subscriptionItem": { "name": "Example plan", "tokenLimit": 100000 },
		"scraperAllowance": { "remaining": 97500, "plans": [{ "remaining": 97500 }] }
	}
}
```

Account fields remain nested in `data`. For example, use `{{ $json.data.tokenUsage }}` or inspect `{{ $json.data.scraperAllowance }}`. The node preserves the API body rather than creating usage summaries.

## Working with n8n output

The node returns n8n items. It does not add the CLI/SDK response envelope containing `status_code`, `data`, and `headers`. A `data` field shown above belongs to the API body itself.

| Operation       | Result expression        |
| --------------- | ------------------------ |
| Scrape HTML     | `{{ $json.html }}`       |
| Scrape Markdown | `{{ $json.markdown }}`   |
| Get Screenshot  | `{{ $json.screenshot }}` |
| Scrape Brand    | `{{ $json.data.brand }}` |
| Scrape JSON     | `{{ $json.data }}`       |
| Web Search      | `{{ $json.data }}`       |
| Get Status      | `{{ $json.data }}`       |

To use a URL produced by a previous node, switch **URL** to expression mode and enter `{{ $json.url }}`. For search, use `{{ $json.query }}` in **Search Query**.

For example, connect a **Code** node after Scrape Markdown, choose **Run Once for All Items**, and count the returned characters:

```javascript
return $input.all().map((item, index) => ({
	json: {
		characterCount: String(item.json.markdown ?? '').length,
	},
	pairedItem: { item: index },
}));
```

## Errors and troubleshooting

HTTP and network failures appear as node execution errors. Input validation rejects invalid URLs, page limits, Token Cap values, screenshot viewport formats, search inputs, and JSON schemas before sending the affected request. Inspect API response fields such as `success`, `status`, and `error` for service-level results.

| Symptom                                              | What to check                                                                                                                                                               |
| ---------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Authentication fails                                 | Check the token in the selected MrScraper API credential.                                                                                                                   |
| Dynamic content is missing                           | Set Browser Rendering to True, or add Wait for Selector, which always sends `browserRendering=true`.                                                                        |
| A scrape takes too long                              | Set Timeout up to 330 seconds and configure Max Retries. The transport allows 30 additional seconds.                                                                        |
| Token Cap is rejected                                | Enter a whole number of at least 1, or remove the option for no limit.                                                                                                      |
| A page behind a login returns the signed-out version | Add **Options > Cookies** with the session cookies as name=value pairs separated by semicolons. Cookies are available for Scrape HTML, Scrape Markdown, and Get Screenshot. |
| Expected Output Schema is rejected                   | Use valid JSON with double quotes and no trailing commas.                                                                                                                   |
| Screenshot settings are rejected                     | Scrape HTML and Scrape JSON use a Screenshot toggle. Get Screenshot uses full, top, or a supported viewport.                                                                |
| Screenshot output is text rather than a file         | Decode the base64 output into binary before passing it to a node requiring a file.                                                                                          |
| Old configuration fields still appear                | Restart `npm run dev`, reload the editor, and confirm n8n is loading this local package rather than another installed copy.                                                 |
| An output expression returns undefined               | Inspect the node's output JSON and map the actual response fields.                                                                                                          |

## Development

Requires Node.js 22 or newer and npm. From the repository directory:

```sh
npm ci
npm run dev
```

Open the URL printed in the terminal to run n8n with the local node. Restart the server after changes if the editor still shows an older configuration.

Run local checks:

```sh
npm run lint
npm test
```

Tests build the package and verify resources, input visibility, descriptions, authentication configuration, request preparation and query order, validation, and JSON GET/POST fallback without calling the production API. To check live behavior, execute the corresponding operation in your local n8n instance with your credential; scraping and search consume quota.

## Resources

- [MrScraper](https://mrscraper.com)
- [MrScraper app](https://app.mrscraper.com)
- [API reference](https://docs.mrscraper.com/docs/api/overview)
- [Changelog](./CHANGELOG.md)

## License

MIT. See [LICENSE](./LICENSE).
