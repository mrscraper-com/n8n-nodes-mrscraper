import type { INodeProperties } from 'n8n-workflow';

export const scraperOptions: INodeProperties[] = [
	{
		displayName: 'Block Resources',
		name: 'blockResources',
		type: 'boolean',
		default: false,
		displayOptions: { hide: { '/operation': ['getScreenshot'] } },
		description:
			'Whether to block images, fonts, and stylesheets from loading. Speeds up scraping and reduces bandwidth usage.',
		routing: { send: { type: 'query', property: 'blockResources' } },
	},
	{
		displayName: 'Cookies',
		name: 'cookies',
		type: 'string',
		typeOptions: { password: true },
		default: '',
		placeholder: 'e.g. cookie_name=value; another_cookie=value',
		displayOptions: {
			show: { '/operation': ['scrapeHtml', 'scrapeMarkdown', 'getScreenshot'] },
		},
		description:
			'Cookies to send to the target site, as name=value pairs separated by semicolons (URL-encoded), for pages behind a login session. The gateway sends them as the Cookie header and never forwards the parameter itself. A standard Cookie request header works too; this parameter wins when both are sent. Requests with cookies skip the result cache.',
		routing: { send: { type: 'query', property: 'cookies' } },
	},
	{
		displayName: 'Max Age',
		name: 'maxAge',
		type: 'number',
		default: 0,
		typeOptions: { minValue: 0, maxValue: 604800000, numberPrecision: 0 },
		description:
			'Return a cached result of the same request when it is newer than the selected age. Set to 0 to always fetch fresh results. A cached result costs the same tokens as the original scrape.',
		routing: { send: { type: 'query', property: 'maxAge' } },
	},
	{
		displayName: 'Max Retries',
		name: 'maxRetries',
		type: 'number',
		default: 3,
		typeOptions: { minValue: 0, numberPrecision: 0 },
		description:
			'Maximum number of retries, as a non-negative integer. Omit this parameter for no limit.',
		routing: { send: { type: 'query', property: 'maxRetries' } },
	},
	{
		displayName: 'Return HTML',
		name: 'html',
		type: 'boolean',
		default: true,
		displayOptions: { show: { '/operation': ['scrapeJson'] } },
		description: 'Whether to include the page HTML in the response',
		routing: { send: { type: 'query', property: 'html' } },
	},
	// Keep the saved options.screenshot parameter for Markdown workflows on node v3.
	{
		displayName: 'Screenshot',
		name: 'screenshot',
		type: 'boolean',
		default: false,
		displayOptions: { show: { '/operation': ['scrapeMarkdown'], '@version': [3] } },
		description: 'Whether to include a Base64-encoded screenshot with the result',
		routing: { send: { type: 'query', property: 'screenshot' } },
	},
	{
		displayName: 'Screenshot',
		name: 'screenshot',
		type: 'boolean',
		default: false,
		displayOptions: { show: { '/operation': ['scrapeHtml'] } },
		description:
			'Whether to capture a screenshot too (forces browser rendering). Set to true to include a screenshot, or false (default) for none.',
		routing: { send: { type: 'query', property: 'screenshot' } },
	},
	{
		displayName: 'Screenshot',
		name: 'screenshot',
		type: 'boolean',
		default: false,
		displayOptions: { show: { '/operation': ['scrapeJson'] } },
		description: 'Whether to include a base64 screenshot in the response',
		routing: { send: { type: 'query', property: 'screenshot' } },
	},
	{
		displayName: 'Timeout',
		name: 'timeout',
		type: 'number',
		default: 300,
		typeOptions: { minValue: 1, maxValue: 330, numberPrecision: 0 },
		description:
			'Maximum seconds to wait for the page to fully load before the request times out. Increase for slow or complex pages.',
		routing: { send: { type: 'query', property: 'timeout' } },
	},
	{
		displayName: 'Token Cap',
		name: 'tokenCap',
		type: 'number',
		default: 20,
		typeOptions: { minValue: 1, numberPrecision: 0 },
		description:
			'Maximum total tokens the scrape and its retries can use. Automatic retries are bounded by this cap, so the total tokens for a single run stay at or below the value you set. Omit for no limit.',
		routing: { send: { type: 'query', property: 'tokenCap' } },
	},
	{
		displayName: 'Wait for Selector',
		name: 'waitForSelector',
		type: 'string',
		default: '',
		placeholder: 'e.g. #content, .product-list, Hotel List',
		description:
			'Pause until a specific CSS selector or text appears on the page. Useful for content that loads asynchronously after the initial page load. Requires a rendered page. Setting this parameter automatically forces browserRendering to true.',
		routing: {
			send: { type: 'query', property: 'waitForSelector', value: '={{ $value || undefined }}' },
		},
	},
];
