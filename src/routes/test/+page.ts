import { error } from '@sveltejs/kit';
import { APP_MODE } from '#lib/config/api';
import type { PageLoad } from './$types';

export const load: PageLoad = () => {
	if (APP_MODE === 'prod') {
		error(404, 'Not Found');
	}
};
