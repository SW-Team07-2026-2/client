import { snapshot, type CaptureFunction } from 'distortion-waves';

const BORDER_WIDTHS = [
	'border-top-width',
	'border-right-width',
	'border-bottom-width',
	'border-left-width'
];

// (element, slot) 단위로 스냅샷 캔버스를 재사용해 반복 캡처 시 풀스크린 캔버스 재할당 방지
const reusableCanvases = new WeakMap<HTMLElement, Partial<Record<string, HTMLCanvasElement>>>();

export const captureWithBorders: CaptureFunction = async ({
	element,
	slot,
	width,
	height,
	scale,
	background,
	ignore
}) => {
	const layer = element.querySelector(`:scope > [data-dw-layer="${slot}"]`);
	const root = getComputedStyle(element);
	const px = (value: string) => parseFloat(value) || 0;
	const left = px(root.borderLeftWidth);
	const top = px(root.borderTopWidth);

	// 패키지의 기본 캡처가 최상위 요소에 적용하는 값
	const rootStyle = {
		'border-radius': '0',
		position: 'absolute',
		left: `${-left}px`,
		top: `${-top}px`,
		right: 'auto',
		bottom: 'auto',
		margin: '0',
		transform: 'none',
		translate: 'none',
		rotate: 'none',
		scale: 'none',
		opacity: '1',
		visibility: 'visible',
		width: `${width + left + px(root.borderRightWidth)}px`,
		height: `${height + top + px(root.borderBottomWidth)}px`,
		'box-sizing': 'border-box',
		'min-width': '0',
		'min-height': '0',
		'max-width': 'none',
		'max-height': 'none'
	};

	let slotMap = reusableCanvases.get(element);
	if (!slotMap) {
		slotMap = {};
		reusableCanvases.set(element, slotMap);
	}

	const { canvas } = await snapshot(element, {
		width,
		height,
		scale,
		background,
		skip: ignore,
		into: slotMap[slot],
		force: (el) => {
			// SVG 내부 도형(<path>/<circle>/<rect> 등)은 CSS border가 없으므로 getComputedStyle 중복 호출 생략
			if (el instanceof SVGElement) {
				return undefined;
			}
			const style = getComputedStyle(el);
			const fixed: Record<string, string> = {};
			// 0px를 포함해 테두리 두께를 항상 기록
			for (const name of BORDER_WIDTHS) fixed[name] = style.getPropertyValue(name);
			if (el === element) Object.assign(fixed, rootStyle);
			if (el === layer) Object.assign(fixed, { opacity: '1', visibility: 'visible' });
			return fixed;
		}
	});

	slotMap[slot] = canvas;
	return canvas;
};
