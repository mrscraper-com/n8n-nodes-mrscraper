import type { INodeProperties } from 'n8n-workflow';

const showOnlyForWebSearch = {
	operation: ['webSearch'],
	resource: ['discovery'],
};

export const webSearchDescription: INodeProperties[] = [
	{
		displayName: 'Search Query',
		name: 'query',
		type: 'string',
		default: '',
		placeholder: 'best hotels in New York',
		required: true,
		displayOptions: {
			show: showOnlyForWebSearch,
		},
		description: 'Search query text, trimmed before sending, containing 1 to 1000 characters',
		routing: {
			send: {
				type: 'query',
				property: 'query',
			},
		},
	},
	{
		displayName: 'Country',
		name: 'country',
		type: 'string',
		default: '',
		placeholder: 'e.g. us',
		displayOptions: {
			show: showOnlyForWebSearch,
		},
		description: 'Two-letter country code to search from, sent in lowercase',
		routing: {
			send: {
				type: 'query',
				property: 'country',
				value: '={{ $value ? $value.toLowerCase() : undefined }}',
			},
		},
	},
	{
		displayName: 'Number of Results',
		name: 'numResults',
		type: 'number',
		default: 10,
		required: true,
		typeOptions: {
			minValue: 10,
			maxValue: 100,
			numberPrecision: 0,
		},
		displayOptions: {
			show: showOnlyForWebSearch,
		},
		description:
			'Number of search results to request, as an integer from 10 to 100. Fewer results may be returned.',
		routing: {
			send: {
				type: 'query',
				property: 'numResults',
			},
		},
	},
];
