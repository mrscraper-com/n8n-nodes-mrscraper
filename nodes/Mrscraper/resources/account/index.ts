import type { INodeProperties, PreSendAction } from 'n8n-workflow';

const showOnlyForAccount = {
	resource: ['account'],
};

// n8n replaces routing.request.timeout with its own default before preSend runs,
// so the fixed 600-second status deadline is set here.
const setStatusTimeout: PreSendAction = async function (requestOptions) {
	requestOptions.timeout = 600000;
	return requestOptions;
};

export const accountDescription: INodeProperties[] = [
	{
		displayName: 'Operation',
		name: 'operation',
		type: 'options',
		noDataExpression: true,
		displayOptions: {
			show: showOnlyForAccount,
		},
		options: [
			{
				name: 'Get Status',
				value: 'accountInformation',
				action: 'Get status',
				description:
					'Return the raw account status API response without summarizing, redacting body fields, or adding calculated fields',
				routing: {
					request: {
						method: 'GET',
						url: '/api/v1/subscription-accounts',
					},
					send: { preSend: [setStatusTimeout] },
				},
			},
		],
		default: 'accountInformation',
	},
];
