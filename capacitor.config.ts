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
			'*.toss.im',
			'*.kakaopay.com',
			'*.kakao.com',
			'*.naver.com',
			'*.payco.com',
			't1.kakaocdn.net',
			'postcode.map.daum.net'
		]
	},
	android: {
		allowMixedContent: false,
		// true로 켜면 Capacitor의 간이 InputConnection이 한글 IME 조합(composing)을 깨뜨리므로 반드시 false 유지
		captureInput: false,
		webContentsDebuggingEnabled: false
	}
};

export default config;
