import { NodeOperationError, type IDataObject, type PreSendAction } from 'n8n-workflow';

// Query fields of each page operation, in the order MrScraper expects them on the wire.
const queryOrder: Record<string, string[]> = {
	scrapeHtml: [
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
	],
	scrapeMarkdown: [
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
	],
	getScreenshot: [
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
	],
	scrapeJson: [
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
	],
};

// Percent-encodes a query component the way n8n serializes request query strings (RFC 3986).
const encode = (value: string) =>
	encodeURIComponent(value).replace(
		/[!'()*]/g,
		(character) => `%${character.charCodeAt(0).toString(16).toUpperCase()}`,
	);

export const preparePageRequest: PreSendAction = async function (requestOptions) {
	const operation = this.getNodeParameter('operation') as string;
	const fail = (message: string): never => {
		throw new NodeOperationError(this.getNode(), message);
	};
	const order = queryOrder[operation] ?? fail(`Unsupported operation: ${operation}`);
	const supplied = (requestOptions.qs ?? {}) as IDataObject;
	// Blank optional fields are unset: their default is sent or they are omitted.
	const input = (name: string) => {
		const value = supplied[name];
		return value === undefined || value === null || String(value).trim() === '' ? undefined : value;
	};
	const text = (name: string) => {
		const value = input(name);
		return value === undefined ? undefined : String(value).trim();
	};
	const integer = <T>(
		name: string,
		value: T,
		minimum: number,
		maximum = Number.MAX_SAFE_INTEGER,
	) => {
		if (
			value !== undefined &&
			(!Number.isInteger(value) || Number(value) < minimum || Number(value) > maximum)
		)
			fail(`${name} must be an integer from ${minimum} to ${maximum}`);
		return value;
	};
	const url = supplied.url;
	try {
		const parsed = new URL(String(url));
		if (!['http:', 'https:'].includes(parsed.protocol))
			fail('URL must be an absolute HTTP or HTTPS URL');
	} catch {
		fail('URL must be an absolute HTTP or HTTPS URL');
	}
	const timeout = integer('timeout', input('timeout') ?? 300, 1, 330);
	const maxAge = integer('maxAge', input('maxAge') ?? 0, 0, 604800000);
	const maxRetries = integer('maxRetries', input('maxRetries'), 0);
	const tokenCap = integer('tokenCap', input('tokenCap'), 1);
	let browserRendering = input('browserRendering');
	if (browserRendering === 'none' || browserRendering === 'auto') browserRendering = undefined;
	else if (browserRendering === 'true' || browserRendering === 'false')
		browserRendering = browserRendering === 'true';
	if (browserRendering !== undefined && typeof browserRendering !== 'boolean')
		fail('Browser Rendering must be None, True, or False');
	const waitForSelector = text('waitForSelector');
	if (waitForSelector !== undefined && waitForSelector.length > 500)
		fail('Wait for Selector must be at most 500 characters');
	let geoCode = text('geoCode');
	if (geoCode !== undefined) {
		if (!/^[a-z]{2}$/i.test(geoCode)) fail('Geo Code must be a two-letter country code');
		geoCode = geoCode.toLowerCase();
	}
	// A wait selector needs a rendered page, so it always sends browserRendering=true.
	if (waitForSelector !== undefined) browserRendering = true;
	const values: IDataObject = {
		url,
		browserRendering,
		timeout,
		warmStart: input('warmStart') ?? false,
		blockResources: input('blockResources') ?? false,
		waitForSelector,
		geoCode,
		saveResult: true,
		tokenCap,
		maxAge,
		maxRetries,
		cookies: text('cookies'),
	};
	if (operation === 'scrapeHtml') {
		const screenshot = input('screenshot') ?? false;
		if (typeof screenshot !== 'boolean') fail('Screenshot must be true or false');
		Object.assign(values, { html: true, markdown: false, screenshot });
		// Capturing a screenshot requires a browser.
		if (screenshot) values.browserRendering = true;
	} else if (operation === 'scrapeMarkdown') {
		const screenshot = this.getNode().typeVersion === 3 ? (input('screenshot') ?? false) : false;
		if (typeof screenshot !== 'boolean') fail('Screenshot must be true or false');
		Object.assign(values, { markdown: true, html: false, screenshot });
	} else if (operation === 'getScreenshot') {
		const capture = String(input('screenshot') ?? 'full');
		const match = /^(\d{3,4})x(\d{3,4})(?:-(\d{2,3}))?$/.exec(capture);
		if (
			!['full', 'top'].includes(capture) &&
			!(
				match &&
				Number(match[1]) >= 100 &&
				Number(match[1]) <= 3840 &&
				Number(match[2]) >= 100 &&
				Number(match[2]) <= 3840 &&
				Number(match[3] ?? 100) >= 25 &&
				Number(match[3] ?? 100) <= 300
			)
		)
			fail('Screenshot must be full, top, or WIDTHxHEIGHT[-ZOOM] (100–3840 pixels, 25–300% zoom)');
		Object.assign(values, {
			screenshot: capture,
			html: false,
			markdown: false,
			browserRendering: true,
		});
	} else {
		let prompt = String(this.getNodeParameter('prompt') ?? '');
		if (!prompt.trim()) fail('Prompt must be a non-empty string');
		const outputSchema = this.getNodeParameter('outputSchema', '') as string | IDataObject;
		if (outputSchema) {
			let schema: unknown;
			try {
				schema = typeof outputSchema === 'string' ? JSON.parse(outputSchema) : outputSchema;
			} catch {
				fail('Expected Output Schema must be valid JSON');
			}
			prompt += `\n\nJson Schema:\n${JSON.stringify(schema)}`;
		}
		const screenshot = input('screenshot') ?? false;
		if (typeof screenshot !== 'boolean') fail('Screenshot must be true or false');
		Object.assign(values, { prompt, agent: 'general', html: input('html') ?? true, screenshot });
	}
	const qs: IDataObject = {};
	for (const key of order) if (values[key] !== undefined) qs[key] = values[key];
	requestOptions.timeout = (Number(qs.timeout) + 30) * 1000;
	requestOptions.method = 'GET';
	delete requestOptions.body;
	const query = Object.entries(qs)
		.map(([key, value]) => `${encode(key)}=${encode(String(value))}`)
		.join('&');
	// Long JSON requests move url, prompt, and agent to a POST body; other fields stay in order.
	if (operation === 'scrapeJson' && `https://api.mrscraper.com/?${query}`.length > 8000) {
		requestOptions.method = 'POST';
		requestOptions.body = { url: qs.url, prompt: qs.prompt, agent: qs.agent };
		for (const key of ['url', 'prompt', 'agent']) delete qs[key];
	}
	requestOptions.qs = qs;
	return requestOptions;
};
