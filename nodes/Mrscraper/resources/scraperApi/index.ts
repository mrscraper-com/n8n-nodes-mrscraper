import type { INodeProperties, PostReceiveAction } from 'n8n-workflow';
import { scraperOptions } from './options';
import { preparePageRequest } from './json';

const resource = ['scraperApi'];
const pageOperations = ['scrapeHtml', 'scrapeMarkdown', 'getScreenshot', 'scrapeJson'];
const apiRequest = { baseURL: 'https://api.mrscraper.com', url: '/' };

const htmlOutput: PostReceiveAction = async function (_items, response) {
	return [{ json: { html: response.body } }];
};

const markdownOutput: PostReceiveAction = async function (_items, response) {
	return [{ json: { markdown: response.body } }];
};

export const scraperApiDescription: INodeProperties[] = [
	{
		displayName: 'Operation',
		name: 'operation',
		type: 'options',
		noDataExpression: true,
		displayOptions: { show: { resource } },
		options: [
			{
				name: 'Get Screenshot',
				value: 'getScreenshot',
				action: 'Get a screenshot',
				description:
					'Capture a base64 PNG screenshot of the full page, the first viewport, or a custom viewport. Browser rendering is always enabled.',
				routing: {
					request: {
						...apiRequest,
						method: 'GET',
						qs: { browserRendering: true, html: false, markdown: false },
					},
					send: { preSend: [preparePageRequest] },
				},
			},
			{
				name: 'Scrape Brand',
				value: 'scrapeBrand',
				action: 'Scrape brand details',
				description:
					"Extract a website's brand identity, including colors, typography, logos, and social links",
				routing: {
					request: {
						...apiRequest,
						method: 'GET',
						qs: { action: 'brand-scraping', bundle: 'none' },
					},
				},
			},
			{
				name: 'Scrape HTML',
				value: 'scrapeHtml',
				action: 'Scrape HTML',
				description: 'Retrieve the raw HTML of a page. Browser rendering is optional.',
				routing: {
					request: {
						...apiRequest,
						method: 'GET',
						qs: { html: true, markdown: false, screenshot: false },
						json: false,
						encoding: 'text',
						headers: { Accept: 'text/html' },
					},
					send: { preSend: [preparePageRequest] },
					output: { postReceive: [htmlOutput] },
				},
			},
			{
				name: 'Scrape JSON',
				value: 'scrapeJson',
				action: 'Scrape JSON',
				description: 'Extract structured JSON from a page using a natural-language prompt',
				routing: {
					request: {
						...apiRequest,
						method: 'GET',
						qs: { agent: 'general', html: true, screenshot: false },
					},
					send: { preSend: [preparePageRequest] },
				},
			},
			{
				name: 'Scrape Markdown',
				value: 'scrapeMarkdown',
				action: 'Scrape markdown',
				description: 'Retrieve a page as clean Markdown. Browser rendering is optional.',
				routing: {
					request: {
						...apiRequest,
						method: 'GET',
						qs: { markdown: true, html: false, screenshot: false },
						json: false,
						encoding: 'text',
						headers: { Accept: 'text/markdown' },
					},
					send: { preSend: [preparePageRequest] },
					output: { postReceive: [markdownOutput] },
				},
			},
		],
		default: 'scrapeHtml',
	},
	{
		displayName: 'URL',
		name: 'url',
		type: 'string',
		default: '',
		required: true,
		placeholder: 'https://example.com',
		displayOptions: {
			show: {
				resource,
				operation: ['scrapeBrand'],
			},
		},
		description: 'Full URL of the page to scrape, including the https:// prefix',
		routing: { send: { type: 'query', property: 'url' } },
	},
	{
		displayName: 'URL',
		name: 'url',
		type: 'string',
		default: '',
		required: true,
		placeholder: 'https://example.com',
		displayOptions: { show: { resource, operation: pageOperations } },
		description: 'Absolute HTTP or HTTPS URL of the page to process',
		routing: { send: { type: 'query', property: 'url' } },
	},
	{
		displayName: 'Prompt',
		name: 'prompt',
		type: 'string',
		typeOptions: { rows: 4 },
		default: 'Extract all data as complete as possible.',
		required: true,
		placeholder: 'Extract the product name, price, and availability',
		displayOptions: { show: { resource, operation: ['scrapeJson'] } },
		description:
			'Describe the data shape you want back (e.g. fields like title, price, rating). This prompt only parses the scraped content. It cannot instruct the scraper flow itself.',
		routing: {
			send: {
				type: 'query',
				property: 'prompt',
			},
		},
	},
	{
		displayName: 'Expected Output Schema',
		name: 'outputSchema',
		type: 'json',
		typeOptions: { rows: 8 },
		default: '',
		placeholder: '{ "name": "string", "price": "number" }',
		displayOptions: { show: { resource, operation: ['scrapeJson'] } },
		description:
			'Optional JSON schema that describes the expected output. It is appended to the prompt to shape the result.',
	},
	{
		displayName: 'Screenshot Mode',
		name: 'screenshotMode',
		type: 'string',
		default: 'full',
		displayOptions: { show: { resource, operation: ['getScreenshot'] } },
		description:
			'Full (default) captures the entire scroll height, top captures the first viewport, or a custom size WIDTHxHEIGHT with optional -ZOOM, e.g. 1280x800 or 1920x1080-75. Width/height 100 to 3840, zoom 25 to 300.',
		routing: { send: { type: 'query', property: 'screenshot' } },
	},
	{
		displayName: 'Browser Rendering',
		name: 'browserRendering',
		type: 'options',
		options: [
			{ name: 'None', value: 'none' },
			{ name: 'True', value: 'true' },
			{ name: 'False', value: 'false' },
		],
		default: 'none',
		displayOptions: {
			show: { resource, operation: ['scrapeHtml', 'scrapeMarkdown', 'scrapeJson'] },
		},
		description:
			'Whether to load the page in a browser: true enables it, false disables it unless required. Omit to try without a browser first and switch automatically if blocked. waitForSelector forces true.',
		routing: { send: { type: 'query', property: 'browserRendering' } },
	},
	{
		displayName: 'Warm Start',
		name: 'warmStart',
		type: 'boolean',
		default: false,
		displayOptions: {
			show: { resource, operation: ['scrapeHtml', 'scrapeMarkdown', 'scrapeJson'] },
		},
		description: 'Whether to warm up session before going directly to the target URL',
		routing: { send: { type: 'query', property: 'warmStart' } },
	},
	{
		displayName: 'Geo Code',
		name: 'geoCode',
		type: 'string',
		default: '',
		placeholder: 'e.g. us',
		displayOptions: { show: { resource, operation: pageOperations } },
		description: 'Two-letter country code to load the page from, sent in lowercase',
		routing: { send: { type: 'query', property: 'geoCode' } },
	},
	{
		displayName: 'Options',
		name: 'options',
		type: 'collection',
		placeholder: 'Add Option',
		default: {},
		displayOptions: { show: { resource, operation: pageOperations } },
		options: scraperOptions,
	},
];
