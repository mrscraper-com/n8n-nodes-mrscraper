const assert = require('node:assert/strict');
const { test } = require('node:test');
const { NodeHelpers } = require('n8n-workflow');
const { Mrscraper } = require('../dist/nodes/Mrscraper/Mrscraper.node.js');
const { MrscraperApi } = require('../dist/credentials/MrscraperApi.credentials.js');

const { description } = new Mrscraper();
const node = { typeVersion: 4 };
const resource = () => description.properties.find((p) => p.name === 'resource');
const operations = (value) =>
	description.properties.find(
		(p) => p.name === 'operation' && p.displayOptions.show.resource.includes(value),
	);
const operation = (value) => operations('scraperApi').options.find((p) => p.value === value);
const parameters = (values, typeVersion = 4) =>
	NodeHelpers.getNodeParameters(
		description.properties,
		{ resource: 'scraperApi', ...values },
		true,
		false,
		{ typeVersion },
		description,
	);
const field = (name, values) =>
	description.properties.find(
		(p) => p.name === name && NodeHelpers.displayParameter(values, p, node, description, values),
	);
const context = (values, helpers = {}, typeVersion = 4) => ({
	getNodeParameter(name, fallback) {
		if (name in values) return values[name];
		if (arguments.length > 1) return fallback;
		throw new Error(`Unexpected parameter: ${name}`);
	},
	getNode: () => ({ name: 'MrScraper', type: 'n8n-nodes-mrscraper.mrscraper', typeVersion }),
	helpers,
});

const pageOperations = ['scrapeHtml', 'scrapeMarkdown', 'getScreenshot', 'scrapeJson'];
const get = (object, path) =>
	path.split('.').reduce((value, key) => (value == null ? undefined : value[key]), object);

// n8n serializes query strings with qs.stringify (RFC 3986): spaces become %20.
const encode = (value) =>
	encodeURIComponent(value).replace(
		/[!'()*]/g,
		(character) => `%${character.charCodeAt(0).toString(16).toUpperCase()}`,
	);
const serialize = (qs) =>
	Object.entries(qs)
		.filter(([, value]) => value !== undefined)
		.map(([key, value]) => `${encode(key)}=${encode(String(value))}`)
		.join('&');

// Mirrors n8n's RoutingNode (n8n-core execution-engine/routing-node.js): resolve the node
// parameters with their defaults, merge routing.request and routing.send of every displayed
// parameter (including the selected operation and the added collection options), set the
// transport timeout to the Request Options timeout or n8n's 300-second default, then run the
// preSend actions in order. That timeout replaces any routing.request timeout, so only a
// preSend action can give a request its own deadline.
const evaluate = (expression, $value) => {
	if (typeof expression !== 'string' || !expression.startsWith('=')) return expression;
	const body = /^=\{\{(.*)\}\}$/s.exec(expression)[1];
	return new Function('$value', `return (${body});`)($value);
};
const merge = (target, source) => {
	for (const [key, value] of Object.entries(source)) {
		if (value && typeof value === 'object' && !Array.isArray(value)) {
			target[key] = merge(target[key] && typeof target[key] === 'object' ? target[key] : {}, value);
		} else if (value !== undefined || !(key in target)) target[key] = value;
	}
	return target;
};
const route = async (values, typeVersion = 4) => {
	const node = { typeVersion };
	const resolved = NodeHelpers.getNodeParameters(
		description.properties,
		values,
		true,
		false,
		node,
		description,
	);
	const request = merge({ qs: {}, body: {}, headers: {} }, description.requestDefaults);
	const preSend = [];
	const visit = (property, path) => {
		if (!NodeHelpers.displayParameter(resolved, property, node, description, resolved)) return;
		const fullPath = path ? `${path}.${property.name}` : property.name;
		const value = 'type' in property ? get(resolved, fullPath) : undefined;
		const routing = property.routing;
		if (routing?.request) merge(request, structuredClone(routing.request));
		if (routing?.send) {
			if (routing.send.property !== undefined) {
				const sent = routing.send.value ? evaluate(routing.send.value, value) : value;
				const target = routing.send.type === 'body' ? 'body' : 'qs';
				merge(request, { [target]: { [routing.send.property]: sent } });
			}
			preSend.push(...(routing.send.preSend ?? []));
		}
		if (property.type === 'options' && Array.isArray(property.options)) {
			const selected = property.options.find((option) => option.value === value);
			if (selected) visit(selected, fullPath);
		} else if (property.type === 'collection') {
			const added = Object.keys(value ?? {});
			for (const option of property.options)
				if (added.includes(option.name) && option.type !== undefined) visit(option, fullPath);
		}
	};
	for (const property of description.properties) visit(property, '');
	const { timeout } = values.requestOptions ?? {};
	request.timeout = timeout || 300000;
	let options = request;
	for (const action of preSend)
		options = await action.call(context(resolved, {}, typeVersion), options);
	return options;
};
const page = (operationName, values = {}, typeVersion = 4) =>
	route(
		{
			resource: 'scraperApi',
			operation: operationName,
			url: 'https://example.com',
			...values,
		},
		typeVersion,
	);

// Standard texts of the MrScraper Standard Service Reference v1.3.
const standardServices = {
	accountInformation:
		'Return the raw account status API response without summarizing, redacting body fields, or adding calculated fields.',
	scrapeHtml: 'Retrieve the raw HTML of a page. Browser rendering is optional.',
	scrapeMarkdown: 'Retrieve a page as clean Markdown. Browser rendering is optional.',
	getScreenshot:
		'Capture a base64 PNG screenshot of the full page, the first viewport, or a custom viewport. Browser rendering is always enabled.',
	scrapeJson: 'Extract structured JSON from a page using a natural-language prompt.',
	webSearch:
		'Search the web and return ranked results with titles, URLs, descriptions, and sources.',
};
const standardParameters = {
	url: 'Absolute HTTP or HTTPS URL of the page to process.',
	prompt:
		'Describe the data shape you want back (e.g. fields like title, price, rating). This prompt only parses the scraped content. It cannot instruct the scraper flow itself.',
	html: 'Whether to include the page HTML in the response.',
	browserRendering:
		'Whether to load the page in a browser: true enables it, false disables it unless required. Omit to try without a browser first and switch automatically if blocked. waitForSelector forces true.',
	timeout:
		'Maximum seconds to wait for the page to fully load before the request times out. Increase for slow or complex pages.',
	warmStart: 'Warm up session before going directly to the target URL.',
	blockResources:
		'Block images, fonts, and stylesheets from loading. Speeds up scraping and reduces bandwidth usage.',
	waitForSelector:
		'Pause until a specific CSS selector or text appears on the page. Useful for content that loads asynchronously after the initial page load. Requires a rendered page. Setting this parameter automatically forces browserRendering to true.',
	geoCode: 'Two-letter country code to load the page from, sent in lowercase.',
	maxAge:
		'Return a cached result of the same request when it is newer than the selected age. Set to 0 to always fetch fresh results. A cached result costs the same tokens as the original scrape.',
	maxRetries:
		'Maximum number of retries, as a non-negative integer. Omit this parameter for no limit.',
	tokenCap:
		'Maximum total tokens the scrape and its retries can use. Automatic retries are bounded by this cap, so the total tokens for a single run stay at or below the value you set. Omit for no limit.',
	cookies:
		'Cookies to send to the target site, as name=value pairs separated by semicolons (URL-encoded), for pages behind a login session. The gateway sends them as the Cookie header and never forwards the parameter itself. A standard Cookie request header works too; this parameter wins when both are sent. Requests with cookies skip the result cache.',
	screenshotCapture:
		'Capture a screenshot too (forces browser rendering). Set to true to include a screenshot, or false (default) for none.',
	screenshotArea:
		'full (default) captures the entire scroll height, top captures the first viewport, or a custom size WIDTHxHEIGHT with optional -ZOOM, e.g. 1280x800 or 1920x1080-75. Width/height 100 to 3840, zoom 25 to 300.',
	includeScreenshot: 'Whether to include a base64 screenshot in the response.',
	query: 'Search query text, trimmed before sending, containing 1 to 1000 characters.',
	country: 'Two-letter country code to search from, sent in lowercase.',
	numResults:
		'Number of search results to request, as an integer from 10 to 100. Fewer results may be returned.',
	token: 'API key used to authenticate the request.',
};
// n8n lint adaptations: a single sentence drops its final period, a boolean description
// starts with "Whether to", and every description starts with an uppercase letter.
const adapt = (text, type) => {
	let result = text.replace('e.g.', '').split('. ').length === 1 ? text.replace(/\.$/, '') : text;
	if (type === 'boolean' && !result.startsWith('Whether'))
		result = `Whether to ${result[0].toLowerCase()}${result.slice(1)}`;
	return result[0].toUpperCase() + result.slice(1);
};
// Fields shown in the node for the given values, including added collection options.
const shown = (values, typeVersion = 4) => {
	const node = { typeVersion };
	const resolved = NodeHelpers.getNodeParameters(
		description.properties,
		values,
		true,
		false,
		node,
		description,
	);
	const result = {};
	for (const property of description.properties) {
		if (['resource', 'operation'].includes(property.name)) continue;
		if (!NodeHelpers.displayParameter(resolved, property, node, description, resolved)) continue;
		if (property.type !== 'collection') {
			result[property.name] = property;
			continue;
		}
		for (const option of property.options) {
			if (!NodeHelpers.displayParameter(resolved, option, node, description, resolved)) continue;
			assert.equal(result[option.name], undefined, `${option.name} is shown once`);
			result[option.name] = option;
		}
	}
	return result;
};
const brandUrlDescription = 'Full URL of the page to scrape, including the https:// prefix';

test('the node exposes exactly three resources and only the requested operations', () => {
	assert.deepEqual(description.version, [3, 4]);
	assert.deepEqual(
		resource()
			.options.map((p) => p.name)
			.sort(),
		['Account', 'Discovery', 'Scraper API'],
	);
	assert.deepEqual(
		operations('scraperApi')
			.options.map((p) => p.name)
			.sort(),
		['Get Screenshot', 'Scrape Brand', 'Scrape HTML', 'Scrape JSON', 'Scrape Markdown'],
	);
	assert.deepEqual(
		operations('discovery').options.map((p) => p.name),
		['Web Search'],
	);
	assert.deepEqual(
		operations('account').options.map((p) => p.name),
		['Get Status'],
	);
	assert.equal(resource().default, 'scraperApi');
	assert.equal(
		description.properties.filter((p) => p.name === 'operation').length,
		3,
		'one operation selector per resource',
	);
});

test('Account keeps the existing Get Status request and header auth', () => {
	assert.equal(description.requestDefaults.baseURL, 'https://api.app.mrscraper.com');
	assert.deepEqual(operations('account').options[0].routing.request, {
		method: 'GET',
		url: '/api/v1/subscription-accounts',
	});
	assert.equal(
		new MrscraperApi().authenticate.properties.headers['x-api-token'],
		'={{$credentials.apiToken}}',
	);
	const [token] = new MrscraperApi().properties;
	assert.equal(token.displayName, 'API Token');
	assert.equal(token.description, adapt(standardParameters.token, token.type));
});

test('Get Status, Web Search, and page requests keep their deadlines over the n8n default', async () => {
	const status = await route({ resource: 'account', operation: 'accountInformation' });
	assert.equal(status.method, 'GET');
	assert.equal(status.baseURL, 'https://api.app.mrscraper.com');
	assert.equal(status.url, '/api/v1/subscription-accounts');
	assert.deepEqual(status.qs, {});
	assert.equal(status.timeout, 600000);
	const search = await route({ resource: 'discovery', operation: 'webSearch', query: 'example' });
	assert.equal(search.timeout, 120000);
	// The fixed deadlines also replace a timeout set under n8n's Request Options.
	const requestOptions = { timeout: 10000 };
	assert.equal(
		(await route({ resource: 'account', operation: 'accountInformation', requestOptions })).timeout,
		600000,
	);
	assert.equal(
		(await route({ resource: 'discovery', operation: 'webSearch', query: 'x', requestOptions }))
			.timeout,
		120000,
	);
	// Page operations allow the Timeout option plus 30 seconds.
	for (const name of pageOperations) {
		assert.equal((await page(name)).timeout, 330000, name);
		assert.equal((await page(name, { options: { timeout: 1 } })).timeout, 31000, name);
		assert.equal((await page(name, { options: { timeout: 330 } })).timeout, 360000, name);
	}
});

test('HTML and Markdown use GET, query URLs, and preserve raw text in valid n8n items', async () => {
	for (const [name, outputKey, body] of [
		['scrapeHtml', 'html', '<h1>Example & test</h1>'],
		['scrapeMarkdown', 'markdown', '# Example\n\nContent'],
	]) {
		const values = parameters({ operation: name });
		const route = operation(name).routing;
		assert.equal(route.request.baseURL, 'https://api.mrscraper.com');
		assert.equal(route.request.method, 'GET');
		assert.equal(route.request.json, false);
		assert.equal(route.request.encoding, 'text');
		assert.equal(route.request.qs[outputKey], true);
		assert.deepEqual(field('url', values).routing.send, { type: 'query', property: 'url' });
		assert.deepEqual(await route.output.postReceive[0]([], { body }), [
			{ json: { [outputKey]: body } },
		]);
	}
	assert.equal(operation('scrapeMarkdown').routing.request.qs.html, false);
});

test('Scrape Brand is a GET with action, bundle, and url in the query and no body', () => {
	const values = parameters({ operation: 'scrapeBrand', url: 'https://books.toscrape.com/' });
	assert.deepEqual(Object.keys(values).sort(), ['operation', 'resource', 'url']);
	const route = operation('scrapeBrand').routing;
	assert.deepEqual(route.request, {
		baseURL: 'https://api.mrscraper.com',
		url: '/',
		method: 'GET',
		qs: { action: 'brand-scraping', bundle: 'none' },
	});
	assert.equal(route.send, undefined);
	assert.equal(route.output, undefined);
	assert.deepEqual(field('url', values).routing.send, { type: 'query', property: 'url' });
});

test('Scrape Brand keeps its operation, URL field, and request exactly as before', async () => {
	assert.deepEqual(operation('scrapeBrand'), {
		name: 'Scrape Brand',
		value: 'scrapeBrand',
		action: 'Scrape brand details',
		description:
			"Extract a website's brand identity, including colors, typography, logos, and social links",
		routing: {
			request: {
				baseURL: 'https://api.mrscraper.com',
				url: '/',
				method: 'GET',
				qs: { action: 'brand-scraping', bundle: 'none' },
			},
		},
	});
	const values = parameters({ operation: 'scrapeBrand', url: 'https://example.com' });
	assert.deepEqual(field('url', values), {
		displayName: 'URL',
		name: 'url',
		type: 'string',
		default: '',
		required: true,
		placeholder: 'https://example.com',
		displayOptions: { show: { resource: ['scraperApi'], operation: ['scrapeBrand'] } },
		description: brandUrlDescription,
		routing: { send: { type: 'query', property: 'url' } },
	});
	assert.deepEqual(Object.keys(shown({ resource: 'scraperApi', operation: 'scrapeBrand' })), [
		'url',
	]);
	const request = await page('scrapeBrand');
	assert.equal(request.method, 'GET');
	assert.equal(request.baseURL, 'https://api.mrscraper.com');
	assert.deepEqual(request.body, {});
	assert.equal(
		serialize(request.qs),
		'action=brand-scraping&bundle=none&url=https%3A%2F%2Fexample.com',
	);
});

test('operation descriptions use the standard service texts adapted for n8n', () => {
	for (const [value, text] of Object.entries(standardServices)) {
		const option =
			[...operations('scraperApi').options, ...operations('discovery').options].find(
				(p) => p.value === value,
			) ?? operations('account').options.find((p) => p.value === value);
		assert.equal(option.description, adapt(text), value);
	}
	assert.equal(
		operation('scrapeJson').description,
		'Extract structured JSON from a page using a natural-language prompt',
	);
});

test('every page and search field shows the standard parameter text adapted for n8n', () => {
	assert.equal(
		adapt(standardParameters.warmStart, 'boolean'),
		'Whether to warm up session before going directly to the target URL',
	);
	assert.match(adapt(standardParameters.screenshotArea, 'string'), /^Full \(default\) captures/);
	const keys = {
		screenshotMode: 'screenshotArea',
		screenshot: { scrapeHtml: 'screenshotCapture', scrapeJson: 'includeScreenshot' },
	};
	for (const name of pageOperations) {
		const fields = shown({ resource: 'scraperApi', operation: name });
		for (const [fieldName, property] of Object.entries(fields)) {
			if (fieldName === 'outputSchema') continue;
			const key = keys[fieldName]?.[name] ?? keys[fieldName] ?? fieldName;
			assert.equal(
				property.description,
				adapt(standardParameters[key], property.type),
				`${name} ${fieldName}`,
			);
		}
	}
	const search = shown({ resource: 'discovery', operation: 'webSearch' });
	assert.deepEqual(Object.keys(search), ['query', 'country', 'numResults']);
	for (const [fieldName, property] of Object.entries(search))
		assert.equal(property.description, adapt(standardParameters[fieldName], property.type));
	assert.deepEqual(
		Object.keys(shown({ resource: 'account', operation: 'accountInformation' })),
		[],
	);
});

test('each operation shows exactly its standard parameters', () => {
	const expected = {
		scrapeHtml: [
			'url',
			'browserRendering',
			'timeout',
			'warmStart',
			'blockResources',
			'waitForSelector',
			'geoCode',
			'maxAge',
			'maxRetries',
			'screenshot',
			'tokenCap',
			'cookies',
		],
		scrapeMarkdown: [
			'url',
			'browserRendering',
			'timeout',
			'warmStart',
			'blockResources',
			'waitForSelector',
			'geoCode',
			'maxAge',
			'maxRetries',
			'tokenCap',
			'cookies',
		],
		getScreenshot: [
			'url',
			'screenshotMode',
			'timeout',
			'waitForSelector',
			'geoCode',
			'maxAge',
			'maxRetries',
			'tokenCap',
			'cookies',
		],
		// Expected Output Schema is an n8n helper that is appended to the prompt.
		scrapeJson: [
			'url',
			'prompt',
			'outputSchema',
			'html',
			'browserRendering',
			'timeout',
			'warmStart',
			'blockResources',
			'waitForSelector',
			'geoCode',
			'maxAge',
			'maxRetries',
			'screenshot',
			'tokenCap',
		],
		scrapeBrand: ['url'],
	};
	for (const [name, fields] of Object.entries(expected))
		assert.deepEqual(
			Object.keys(shown({ resource: 'scraperApi', operation: name })).sort(),
			[...fields].sort(),
			name,
		);
});

test('Token Cap and Cookies are options only on the operations that accept them', () => {
	for (const name of pageOperations) {
		const fields = shown({ resource: 'scraperApi', operation: name });
		const tokenCap = fields.tokenCap;
		assert.equal(tokenCap.type, 'number');
		assert.deepEqual(tokenCap.typeOptions, { minValue: 1, numberPrecision: 0 });
		assert.deepEqual(tokenCap.routing.send, { type: 'query', property: 'tokenCap' });
		if (name === 'scrapeJson') assert.equal(fields.cookies, undefined);
		else assert.equal(fields.cookies.type, 'string');
	}
	const cookies = shown({ resource: 'scraperApi', operation: 'scrapeHtml' }).cookies;
	assert.deepEqual(cookies.typeOptions, { password: true });
	assert.equal(cookies.default, '');
	assert.deepEqual(cookies.routing.send, { type: 'query', property: 'cookies' });
	for (const values of [
		{ resource: 'scraperApi', operation: 'scrapeJson' },
		{ resource: 'scraperApi', operation: 'scrapeBrand' },
		{ resource: 'discovery', operation: 'webSearch' },
		{ resource: 'account', operation: 'accountInformation' },
	]) {
		const fields = shown(values);
		assert.equal('cookies' in fields, false, values.operation);
		if (values.operation !== 'scrapeJson') assert.equal('tokenCap' in fields, false);
	}
});

test('Screenshot is boolean for HTML and JSON, absent for Markdown, and saved values resolve', async () => {
	const html = shown({ resource: 'scraperApi', operation: 'scrapeHtml' }).screenshot;
	const json = shown({ resource: 'scraperApi', operation: 'scrapeJson' }).screenshot;
	for (const option of [html, json]) {
		assert.equal(option.type, 'boolean');
		assert.equal(option.default, false);
		assert.deepEqual(option.routing.send, { type: 'query', property: 'screenshot' });
	}
	assert.notEqual(html, json);
	assert.equal(html.description, adapt(standardParameters.screenshotCapture, 'boolean'));
	assert.equal(json.description, adapt(standardParameters.includeScreenshot, 'boolean'));
	for (const name of ['scrapeMarkdown', 'getScreenshot'])
		assert.equal('screenshot' in shown({ resource: 'scraperApi', operation: name }), false);
	for (const name of ['scrapeHtml', 'scrapeJson']) {
		const saved = { operation: name, url: 'https://example.com', options: { screenshot: true } };
		assert.equal(parameters(saved).options.screenshot, true, name);
		assert.equal((await page(name, saved)).qs.screenshot, true, name);
	}
	const markdown = { operation: 'scrapeMarkdown', options: { screenshot: true } };
	assert.equal('screenshot' in parameters(markdown).options, false);
	assert.equal((await page('scrapeMarkdown', markdown)).qs.screenshot, false);
	const area = field('screenshotMode', parameters({ operation: 'getScreenshot' }));
	assert.equal(area.type, 'string');
	assert.equal(area.default, 'full');
	assert.deepEqual(area.routing.send, { type: 'query', property: 'screenshot' });
});

test('Markdown keeps the Screenshot option and saved values on node v3 only', async () => {
	const saved = { operation: 'scrapeMarkdown', options: { screenshot: true } };
	const v3 = shown({ resource: 'scraperApi', ...saved }, 3).screenshot;
	assert.equal(v3.type, 'boolean');
	assert.equal(v3.default, false);
	assert.deepEqual(v3.displayOptions.show, { '/operation': ['scrapeMarkdown'], '@version': [3] });
	assert.deepEqual(v3.routing.send, { type: 'query', property: 'screenshot' });
	assert.equal(parameters(saved, 3).options.screenshot, true);
	assert.equal(shown({ resource: 'scraperApi', ...saved }, 4).screenshot, undefined);
	assert.equal('screenshot' in parameters(saved, 4).options, false);
	for (const typeVersion of [3, 4]) {
		for (const screenshot of [undefined, false, true]) {
			for (const browserRendering of ['none', 'false', 'true']) {
				const request = await page(
					'scrapeMarkdown',
					{
						browserRendering,
						options: screenshot === undefined ? {} : { screenshot },
					},
					typeVersion,
				);
				assert.equal(request.qs.screenshot, typeVersion === 3 ? (screenshot ?? false) : false);
				assert.equal(
					request.qs.browserRendering,
					{ none: undefined, false: false, true: true }[browserRendering],
				);
				assert.equal(request.qs.markdown, true);
				assert.equal(request.qs.html, false);
			}
		}
		const waiting = await page(
			'scrapeMarkdown',
			{
				browserRendering: 'false',
				options: { screenshot: true, waitForSelector: 'body' },
			},
			typeVersion,
		);
		assert.equal(waiting.qs.browserRendering, true);
		// Other operations retain their request behavior on both node versions.
		for (const name of ['scrapeHtml', 'scrapeJson', 'getScreenshot']) {
			assert.deepEqual(await page(name, {}, typeVersion), await page(name, {}, 4));
		}
	}
	// Guard execution as well as UI visibility: stale v4 query values cannot enable screenshots.
	const prepare = operation('scrapeMarkdown').routing.send.preSend[0];
	const request = (screenshot, typeVersion) =>
		prepare.call(context({ operation: 'scrapeMarkdown' }, {}, typeVersion), {
			qs: { url: 'https://example.com', screenshot },
		});
	assert.equal((await request(true, 3)).qs.screenshot, true);
	assert.equal((await request(true, 4)).qs.screenshot, false);
	await assert.rejects(() => request('full', 3), /Screenshot must be true or false/);
});

test('default page requests send the standard query fields in order', async () => {
	const url = 'url=https%3A%2F%2Fexample.com';
	const expected = {
		scrapeHtml: `${url}&html=true&markdown=false&timeout=300&warmStart=false&blockResources=false&saveResult=true&maxAge=0&screenshot=false`,
		scrapeMarkdown: `${url}&markdown=true&html=false&screenshot=false&timeout=300&warmStart=false&blockResources=false&saveResult=true&maxAge=0`,
		getScreenshot: `${url}&screenshot=full&html=false&markdown=false&browserRendering=true&timeout=300&saveResult=true&maxAge=0`,
		scrapeJson: `${url}&prompt=Extract%20all%20data%20as%20complete%20as%20possible.&agent=general&html=true&timeout=300&warmStart=false&blockResources=false&saveResult=true&maxAge=0&screenshot=false`,
	};
	for (const [name, query] of Object.entries(expected)) {
		const request = await page(name);
		assert.equal(serialize(request.qs), query, name);
		assert.equal(request.method, 'GET');
		assert.equal(request.baseURL, 'https://api.mrscraper.com');
		assert.equal(request.url, '/');
		assert.equal(request.timeout, 330000);
		assert.equal(request.body, undefined);
	}
});

test('page requests reproduce the reference example queries', async () => {
	const examples = [
		[
			'scrapeHtml',
			{
				browserRendering: 'true',
				warmStart: true,
				options: {
					waitForSelector: 'body',
					timeout: 120,
					tokenCap: 20,
					cookies: 'cookie_name=value',
				},
			},
			'url=https%3A%2F%2Fexample.com&html=true&markdown=false&browserRendering=true&timeout=120&warmStart=true&blockResources=false&waitForSelector=body&saveResult=true&tokenCap=20&maxAge=0&screenshot=false&cookies=cookie_name%3Dvalue',
		],
		[
			'scrapeMarkdown',
			{
				warmStart: true,
				options: { maxAge: 86400000, tokenCap: 20, cookies: 'cookie_name=value' },
			},
			'url=https%3A%2F%2Fexample.com&markdown=true&html=false&screenshot=false&timeout=300&warmStart=true&blockResources=false&saveResult=true&tokenCap=20&maxAge=86400000&cookies=cookie_name%3Dvalue',
		],
		[
			'getScreenshot',
			{
				screenshotMode: 'top',
				options: { timeout: 120, tokenCap: 20, cookies: 'cookie_name=value' },
			},
			'url=https%3A%2F%2Fexample.com&screenshot=top&html=false&markdown=false&browserRendering=true&timeout=120&saveResult=true&tokenCap=20&maxAge=0&cookies=cookie_name%3Dvalue',
		],
		[
			'scrapeJson',
			{ prompt: 'Extract the title.', browserRendering: 'true', options: { tokenCap: 20 } },
			'url=https%3A%2F%2Fexample.com&prompt=Extract%20the%20title.&agent=general&html=true&browserRendering=true&timeout=300&warmStart=false&blockResources=false&saveResult=true&tokenCap=20&maxAge=0&screenshot=false',
		],
	];
	for (const [name, values, query] of examples) {
		const request = await page(name, values);
		assert.equal(serialize(request.qs), query, name);
	}
	assert.equal((await page('scrapeHtml', examples[0][1])).timeout, 150000);
});

test('every option is sent in its standard position', async () => {
	const options = {
		blockResources: true,
		cookies: '  cookie_name=value; theme=dark  ',
		maxAge: 1000,
		maxRetries: 0,
		timeout: 60,
		tokenCap: 1,
		waitForSelector: '  .product-list  ',
	};
	const html = await page('scrapeHtml', {
		browserRendering: 'false',
		warmStart: true,
		geoCode: ' GB ',
		options: { ...options, screenshot: true },
	});
	assert.deepEqual(html.qs, {
		url: 'https://example.com',
		html: true,
		markdown: false,
		browserRendering: true,
		timeout: 60,
		warmStart: true,
		blockResources: true,
		waitForSelector: '.product-list',
		geoCode: 'gb',
		saveResult: true,
		tokenCap: 1,
		maxAge: 1000,
		maxRetries: 0,
		screenshot: true,
		cookies: 'cookie_name=value; theme=dark',
	});
	assert.deepEqual(Object.keys(html.qs), [
		'url',
		'html',
		'markdown',
		'browserRendering',
		'timeout',
		'warmStart',
		'blockResources',
		'waitForSelector',
		'geoCode',
		'saveResult',
		'tokenCap',
		'maxAge',
		'maxRetries',
		'screenshot',
		'cookies',
	]);
	assert.match(serialize(html.qs), /&cookies=cookie_name%3Dvalue%3B%20theme%3Ddark$/);
	const markdown = await page('scrapeMarkdown', {
		browserRendering: 'false',
		warmStart: true,
		geoCode: 'gb',
		options,
	});
	assert.deepEqual(Object.keys(markdown.qs), [
		'url',
		'markdown',
		'html',
		'screenshot',
		'browserRendering',
		'timeout',
		'warmStart',
		'blockResources',
		'waitForSelector',
		'geoCode',
		'saveResult',
		'tokenCap',
		'maxAge',
		'maxRetries',
		'cookies',
	]);
	assert.equal(markdown.qs.browserRendering, true);
	const screenshot = await page('getScreenshot', {
		screenshotMode: '1920x1080-75',
		geoCode: 'gb',
		options,
	});
	assert.deepEqual(Object.keys(screenshot.qs), [
		'url',
		'screenshot',
		'html',
		'markdown',
		'browserRendering',
		'timeout',
		'waitForSelector',
		'geoCode',
		'saveResult',
		'tokenCap',
		'maxAge',
		'maxRetries',
		'cookies',
	]);
	assert.equal(screenshot.qs.screenshot, '1920x1080-75');
	const json = await page('scrapeJson', {
		browserRendering: 'false',
		warmStart: true,
		geoCode: 'gb',
		options: { ...options, html: false, screenshot: true },
	});
	assert.deepEqual(Object.keys(json.qs), [
		'url',
		'prompt',
		'agent',
		'html',
		'browserRendering',
		'timeout',
		'warmStart',
		'blockResources',
		'waitForSelector',
		'geoCode',
		'saveResult',
		'tokenCap',
		'maxAge',
		'maxRetries',
		'screenshot',
	]);
	assert.equal(json.qs.html, false);
	assert.equal(json.qs.browserRendering, true);
	assert.equal('cookies' in json.qs, false);
});

test('Wait for Selector and the HTML screenshot force browser rendering', async () => {
	for (const name of ['scrapeHtml', 'scrapeMarkdown', 'scrapeJson']) {
		for (const browserRendering of ['none', 'true', 'false']) {
			const waiting = await page(name, { browserRendering, options: { waitForSelector: 'body' } });
			assert.equal(waiting.qs.browserRendering, true, `${name} ${browserRendering}`);
			assert.equal(waiting.qs.waitForSelector, 'body');
			const blank = await page(name, { browserRendering, options: { waitForSelector: '   ' } });
			assert.equal(
				blank.qs.browserRendering,
				{ none: undefined, true: true, false: false }[browserRendering],
			);
			assert.equal('waitForSelector' in blank.qs, false);
		}
	}
	for (const browserRendering of ['none', 'true', 'false']) {
		const html = await page('scrapeHtml', { browserRendering, options: { screenshot: true } });
		assert.equal(html.qs.browserRendering, true);
		assert.equal(html.qs.screenshot, true);
		const plain = await page('scrapeHtml', { browserRendering, options: { screenshot: false } });
		assert.equal(plain.qs.screenshot, false);
		assert.equal(
			plain.qs.browserRendering,
			{ none: undefined, true: true, false: false }[browserRendering],
		);
		const json = await page('scrapeJson', { browserRendering, options: { screenshot: true } });
		assert.equal(json.qs.screenshot, true);
		assert.equal(
			json.qs.browserRendering,
			{ none: undefined, true: true, false: false }[browserRendering],
		);
	}
	const json = await page('scrapeJson', { options: { html: false, screenshot: true } });
	assert.equal(
		serialize(json.qs),
		'url=https%3A%2F%2Fexample.com&prompt=Extract%20all%20data%20as%20complete%20as%20possible.&agent=general&html=false&timeout=300&warmStart=false&blockResources=false&saveResult=true&maxAge=0&screenshot=true',
	);
});

test('blank optional fields are omitted or fall back to their defaults', async () => {
	const request = await page('scrapeHtml', {
		geoCode: '  ',
		options: { cookies: '   ', tokenCap: null, maxRetries: null, timeout: null, maxAge: '' },
	});
	assert.equal(
		serialize(request.qs),
		'url=https%3A%2F%2Fexample.com&html=true&markdown=false&timeout=300&warmStart=false&blockResources=false&saveResult=true&maxAge=0&screenshot=false',
	);
	assert.equal((await page('getScreenshot', { screenshotMode: '  ' })).qs.screenshot, 'full');
});

const prepare = operation('scrapeJson').routing.send.preSend[0];
const pageRequest = (operationName, extra = {}, values = {}) =>
	prepare.call(context({ operation: operationName, prompt: 'Extract names', ...values }), {
		method: 'GET',
		qs: { ...operation(operationName).routing.request.qs, url: 'https://example.com', ...extra },
	});

test('page requests drop legacy and unsupported query fields', async () => {
	for (const name of pageOperations) {
		const result = await pageRequest(name, {
			action: 'legacy-action',
			agent: 'other',
			bundle: 'none',
			browserRendering: 'none',
			screenshot: name === 'getScreenshot' ? 'full' : false,
			proxy: 'secret',
			proxyCountry: 'us',
			super: true,
			token: 'secret',
			returnCookie: true,
			saveResult: false,
			waitUntil: 'load',
			...(name === 'scrapeJson' ? { cookies: 'cookie_name=value' } : {}),
		});
		assert.equal(result.method, 'GET');
		assert.equal(result.timeout, 330000);
		assert.equal(result.qs.saveResult, true);
		assert.equal(result.qs.maxAge, 0);
		assert.equal(result.qs.timeout, 300);
		for (const key of [
			'action',
			'bundle',
			'proxy',
			'proxyCountry',
			'super',
			'token',
			'returnCookie',
			'waitUntil',
			'cookies',
			'tokenCap',
		])
			assert.equal(key in result.qs, false, `${name} ${key}`);
		assert.equal(result.qs.agent, name === 'scrapeJson' ? 'general' : undefined);
		assert.equal(result.qs.browserRendering, name === 'getScreenshot' ? true : undefined);
		if (name === 'getScreenshot') {
			assert.equal('warmStart' in result.qs, false);
			assert.equal('blockResources' in result.qs, false);
		}
	}
	const properties = [
		...description.properties,
		...field('options', parameters({ operation: 'scrapeHtml' })).options,
	];
	for (const key of ['proxy', 'proxyCountry', 'super', 'returnCookie', 'saveResult', 'waitUntil'])
		assert.equal(
			properties.some((p) => p.name === key),
			false,
		);
	assert.equal(parameters({ operation: 'scrapeHtml' }).browserRendering, 'none');
	const markdown = await pageRequest('scrapeMarkdown', { screenshot: true, html: true });
	assert.equal(markdown.qs.screenshot, false);
	assert.equal(markdown.qs.html, false);
	assert.equal(markdown.qs.markdown, true);
});

test('JSON uses GET and falls back to POST with only url, prompt, agent in body', async () => {
	const short = await pageRequest('scrapeJson', {}, { outputSchema: '{"name":"string"}' });
	assert.equal(short.method, 'GET');
	assert.equal(short.body, undefined);
	assert.equal(short.qs.prompt, 'Extract names\n\nJson Schema:\n{"name":"string"}');
	const prompt = 'Extract '.repeat(1500);
	const long = await pageRequest('scrapeJson', { timeout: 120, tokenCap: 20 }, { prompt });
	assert.equal(long.method, 'POST');
	assert.deepEqual(long.body, { url: 'https://example.com', prompt, agent: 'general' });
	assert.equal(long.qs.prompt, undefined);
	assert.equal(long.qs.timeout, 120);
	assert.equal(long.timeout, 150000);
	assert.deepEqual(Object.keys(long.qs), [
		'html',
		'timeout',
		'warmStart',
		'blockResources',
		'saveResult',
		'tokenCap',
		'maxAge',
		'screenshot',
	]);
	assert.equal(
		serialize(long.qs),
		'html=true&timeout=120&warmStart=false&blockResources=false&saveResult=true&tokenCap=20&maxAge=0&screenshot=false',
	);
	// The 8,000-character limit is measured on the URL n8n sends, where a space is %20.
	const spaced = 'a '.repeat(2600);
	assert.ok(`https://api.mrscraper.com/?prompt=${spaced.replace(/ /g, '+')}`.length < 8000);
	assert.equal((await pageRequest('scrapeJson', {}, { prompt: spaced })).method, 'POST');
	const limit = await pageRequest('scrapeJson', {}, { prompt: 'a' });
	const fixed = `https://api.mrscraper.com/?${serialize(limit.qs)}`.length - 1;
	const fits = await pageRequest('scrapeJson', {}, { prompt: 'a'.repeat(8000 - fixed) });
	assert.equal(`https://api.mrscraper.com/?${serialize(fits.qs)}`.length, 8000);
	assert.equal(fits.method, 'GET');
	const over = await pageRequest('scrapeJson', {}, { prompt: 'a'.repeat(8001 - fixed) });
	assert.equal(over.method, 'POST');
	await assert.rejects(
		() => pageRequest('scrapeJson', {}, { outputSchema: '{invalid' }),
		/valid JSON/,
	);
});

test('page controls validate SDK limits and preserve false and zero', async () => {
	const result = await pageRequest('scrapeHtml', {
		screenshot: false,
		browserRendering: false,
		maxRetries: 0,
		geoCode: 'GB',
	});
	assert.equal(result.qs.browserRendering, false);
	assert.equal(result.qs.maxRetries, 0);
	assert.equal(result.qs.geoCode, 'gb');
	assert.equal((await pageRequest('scrapeHtml', { tokenCap: 1 })).qs.tokenCap, 1);
	for (const [extra, message] of [
		[{ timeout: 0 }, /timeout must be an integer from 1 to 330/],
		[{ timeout: 331 }, /timeout/],
		[{ timeout: '120' }, /timeout/],
		[{ maxAge: -1 }, /maxAge/],
		[{ maxAge: 604800001 }, /maxAge/],
		[{ maxRetries: -1 }, /maxRetries/],
		[{ maxRetries: 1.5 }, /maxRetries/],
		[{ tokenCap: 0 }, /tokenCap must be an integer from 1/],
		[{ tokenCap: -5 }, /tokenCap/],
		[{ tokenCap: 1.5 }, /tokenCap/],
		[{ tokenCap: true }, /tokenCap/],
		[{ tokenCap: '20' }, /tokenCap/],
		[{ geoCode: 'USA' }, /Geo Code/],
		[{ geoCode: 'u1' }, /Geo Code/],
		[{ waitForSelector: 'x'.repeat(501) }, /Wait for Selector/],
		[{ screenshot: 'full' }, /Screenshot must be true or false/],
		[{ screenshot: '1280x800' }, /Screenshot must be true or false/],
		[{ browserRendering: 'yes' }, /Browser Rendering/],
		[{ url: 'file:///tmp/example' }, /URL/],
		[{ url: 'example.com' }, /URL/],
		[{ url: '' }, /URL/],
	]) {
		await assert.rejects(() => pageRequest('scrapeHtml', extra), message);
	}
	await assert.rejects(() => pageRequest('scrapeJson', { screenshot: 'top' }), /Screenshot/);
	await assert.rejects(() => pageRequest('scrapeJson', {}, { prompt: '   ' }), /Prompt/);
	for (const capture of [
		'99x800',
		'3841x800',
		'1280x99',
		'1280x800-24',
		'1280x800-301',
		'full ',
		'side',
	])
		await assert.rejects(() => pageRequest('getScreenshot', { screenshot: capture }), /Screenshot/);
	for (const capture of ['full', 'top', '100x100', '3840x3840', '1280x800-25', '1920x1080-300'])
		assert.equal(
			(await pageRequest('getScreenshot', { screenshot: capture })).qs.screenshot,
			capture,
		);
	assert.equal(
		(await pageRequest('scrapeJson', { waitForSelector: 'x'.repeat(500) })).qs.waitForSelector
			.length,
		500,
	);
	const screenshot = await pageRequest('getScreenshot', { screenshot: 'top' });
	assert.equal(screenshot.qs.html, false);
	assert.equal(screenshot.qs.markdown, false);
	assert.equal('warmStart' in screenshot.qs, false);
});

test('search uses GET query parameters and credentials use both SDK auth headers', () => {
	const route = operations('discovery').options[0].routing;
	assert.equal(route.request.method, 'GET');
	assert.equal(route.send.type, 'query');
	for (const name of ['query', 'country', 'numResults']) {
		assert.equal(
			field(name, { resource: 'discovery', operation: 'webSearch' }).routing.send.type,
			'query',
		);
	}
	assert.equal(field('country', { resource: 'discovery', operation: 'webSearch' }).default, '');
	assert.equal(
		field('numResults', { resource: 'discovery', operation: 'webSearch' }).typeOptions.maxValue,
		100,
	);
	assert.equal(
		new MrscraperApi().authenticate.properties.headers.Authorization,
		'=Bearer {{$credentials.apiToken}}',
	);
	assert.equal(new MrscraperApi().test.request.baseURL, 'https://api.app.mrscraper.com');
});

test('search preparation trims input, omits country, and validates SDK limits', async () => {
	const prepareSearch = operations('discovery').options[0].routing.send.preSend[0];
	const run = (values) =>
		prepareSearch.call(context({ query: '  example  ', numResults: 10, ...values }), {
			qs: { token: 'legacy' },
			body: { query: 'old' },
		});
	const result = await run({});
	assert.deepEqual(result.qs, { action: 'websearch', query: 'example', numResults: 10 });
	assert.deepEqual(Object.keys(result.qs), ['action', 'query', 'numResults']);
	assert.equal(result.body, undefined);
	const localized = await run({ country: ' GB ', numResults: 20 });
	assert.deepEqual(Object.keys(localized.qs), ['action', 'query', 'country', 'numResults']);
	assert.equal(serialize(localized.qs), 'action=websearch&query=example&country=gb&numResults=20');
	assert.equal((await run({ numResults: null })).qs.numResults, 10);
	for (const values of [
		{ query: '' },
		{ query: '   ' },
		{ query: 'x'.repeat(1001) },
		{ country: 'USA' },
		{ numResults: 101 },
		{ numResults: 9 },
		{ numResults: 10.5 },
	])
		await assert.rejects(() => run(values));
	const routed = await route({
		resource: 'discovery',
		operation: 'webSearch',
		query: ' best coffee in new york ',
		country: 'US',
		numResults: 20,
	});
	assert.equal(
		serialize(routed.qs),
		'action=websearch&query=best%20coffee%20in%20new%20york&country=us&numResults=20',
	);
	assert.equal(routed.timeout, 120000);
	assert.equal(
		serialize((await route({ resource: 'discovery', operation: 'webSearch', query: 'x' })).qs),
		'action=websearch&query=x&numResults=10',
	);
});

test('HTML and Markdown omit action and keep the Browser Rendering choices', async () => {
	for (const name of ['scrapeHtml', 'scrapeMarkdown']) {
		const values = parameters({ operation: name });
		const options = field('options', values).options;
		assert.equal(
			options.some((p) => p.name === 'action' || p.name === 'screenshotArea'),
			false,
		);
		assert.deepEqual(
			field('browserRendering', values).options.map((p) => p.value),
			['none', 'true', 'false'],
		);
		for (const browser of ['none', 'true', 'false']) {
			const result = await pageRequest(name, {
				action: 'legacy-action',
				screenshot: false,
				browserRendering: browser,
			});
			assert.equal(result.qs.action, undefined);
			assert.equal(result.qs.screenshot, false);
			assert.equal(result.qs.browserRendering, browser === 'none' ? undefined : browser === 'true');
		}
	}
});

test('Geo Code is a main field for every page operation', () => {
	for (const name of pageOperations) {
		const values = parameters({ operation: name });
		assert.equal(values.geoCode, '');
		assert.deepEqual(field('geoCode', values).routing.send, { type: 'query', property: 'geoCode' });
		assert.equal(
			field('options', values).options.some((p) => p.name === 'geoCode'),
			false,
		);
	}
	assert.equal(field('geoCode', parameters({ operation: 'scrapeBrand' })), undefined);
});
