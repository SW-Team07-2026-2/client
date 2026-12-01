import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
	appId: 'kr.co.indig.app',
	appName: 'INDIG',
	webDir: 'capacitor-web',
	server: {
		url: 'https://indig.co.kr',
		cleartext: false,
		errorPath: 'index.html',
		allowNavigation: [
			'indig.co.kr',
			'*.indig.co.kr',
			'kauth.kakao.com',
			'accounts.kakao.com',
			'logins.daum.net',
			'*.tosspayments.com',
			't1.kakaocdn.net',
			'postcode.map.daum.net'
		]
	},
	android: {
		allowMixedContent: false,
		captureInput: true,
		webContentsDebuggingEnabled: false
	}
};

export default config;
