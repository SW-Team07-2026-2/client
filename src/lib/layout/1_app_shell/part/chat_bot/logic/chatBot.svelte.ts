import { page } from '$app/state';
import { auth } from '#lib/auth';
import { alertDialog, bgm, catalogFeed, isMobile } from '#lib/common/logic';
import { prefersReducedMotion } from '#lib/common/type/spring';
import type { BotState } from '../design/Bot.svelte';
import { aiUiDriver, type AiUiStep } from './aiUiDriver.svelte';
import {
	createAttachmentsFromFiles,
	detectMediaCategoryFromMeta
} from './attachment';
import {
	DEFAULT_CHAT_API_URL,
	deleteChatHistory,
	fetchChatHistory,
	streamAIChat,
	uploadChatFile,
	type ChatActionPayload,
	type ChatClientContext,
	type ChatHistoryResponse,
	type ChatUploadAttachment
} from './chatStream';
import type { AgentStep, ChatAttachment, ChatMessage } from './types';

function cleanStepLabel(text: string): string {
	return text.replace(/\.+$/, '').trim();
}

function normalizeDetailLines(detail?: string | string[]): string[] {
	const lines: string[] = [];
	if (typeof detail === 'string') {
		const trimmed = detail.trim();
		if (trimmed) lines.push(trimmed);
	} else if (Array.isArray(detail)) {
		for (const item of detail) {
			const trimmed = String(item ?? '').trim();
			if (trimmed) lines.push(trimmed);
		}
	}
	return lines;
}

const RETRY_DELAYS_MS = [1000, 1000, 3000, 5000, 10000, 60000] as const;
const MAX_INPUT_LENGTH = 100;
const TRANSIENT_AI_ERROR_MESSAGE =
	'앗, 지금은 답변을 준비하는 데 잠시 문제가 생겼어요. 조금만 기다렸다가 다시 말씀해 주실래요?';
const ABORTED_EMPTY_MESSAGE = '답변 생성을 중단했어요.';
const SERVICE_UNAVAILABLE_MESSAGE =
	'지금 딘디 서비스에 잠시 문제가 생겼어요. 빠르게 확인하고 돌아올 테니 조금만 기다려 주세요!';

function isServerOutageError(errCode?: string, status?: number | null, isStreamError = false): boolean {
	// SSE 스트림이 이미 열려 서버 응답 중 발생한 에러(Gemini API 키·모델 오류 등)는 서버 장애로 취급하지 않음
	if (isStreamError) return false;
	if (status === 401 || status === 403 || status === 502 || status === 503 || status === 504) {
		return true;
	}
	if (
		errCode === 'SERVICE_UNAVAILABLE' ||
		errCode === 'BAD_GATEWAY' ||
		errCode === 'TOKEN_INVALID' ||
		errCode === 'CSRF_INVALID'
	) {
		return true;
	}
	return false;
}

function getCurrentTime(): string {
	const now = new Date();
	const hours = now.getHours();
	const minutes = now.getMinutes().toString().padStart(2, '0');
	const period = hours >= 12 ? '오후' : '오전';
	const formattedHours = hours % 12 || 12;
	return `${period} ${formattedHours}:${minutes}`;
}

export interface MobileBotBubble {
	text: string;
	thinking?: boolean;
}

function toPlainBubbleText(raw: string): string {
	return raw
		.replace(/```[\s\S]*?```/g, ' ')
		.replace(/[*_`#>~]+/g, '')
		.replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
		.replace(/\s+/g, ' ')
		.trim();
}

export interface ChatBotControllerCallbacks {
	onScrollToBottom?: (smooth?: boolean) => void | Promise<void>;
	onBotStateChange?: (state: BotState) => void;
	onOpenChange?: (open: boolean) => void;
	isChatOpen?: () => boolean;
	onMobileBubbleChange?: (bubble: MobileBotBubble | null) => void;
}

/**
 * 1_app_shell/part/chat_bot 비즈니스 로직 컨트롤러
 * - 대화 기록 복원/초기화, SSE 스트리밍, 첨부파일 업로드/관리, 자동 재시도, BGM 액션 제어 전담
 * - design/ 컴포넌트들은 이 컨트롤러의 상태와 액션 콜백만 받아 순수 렌더링합니다.
 */
export class ChatBotController {
	messages = $state<ChatMessage[]>([]);
	inputText = $state('');
	attachedFiles = $state<ChatAttachment[]>([]);
	hasInitiatedGreeting = $state(false);
	isHistoryLoaded = $state(false);
	hasTruncatedNotice = $state(false);
	isServiceUnavailable = $state(false);
	serviceErrorStatus = $state<number | null>(null);
	isRefreshing = $state(false);
	isResetting = $state(false);
	isGenerating = $state(false);
	currentStatus = $state<string | null>(null);
	attachmentError = $state<string | null>(null);
	botState = $state<BotState>('idle');
	dotCount = $state(1);

	readonly maxLength = MAX_INPUT_LENGTH;

	private apiUrl: string;
	private callbacks: ChatBotControllerCallbacks;
	private abortCtrl: AbortController | null = null;
	private onAbortActiveStream: (() => void) | null = null;
	private isLoadingHistory = false;
	private retryAttempt = 0;
	private retryTimer: ReturnType<typeof setTimeout> | null = null;
	private happyTimer: ReturnType<typeof setTimeout> | null = null;
	private dotTimer: ReturnType<typeof setInterval> | null = null;
	private attachmentErrorTimer: ReturnType<typeof setTimeout> | null = null;
	private mobileBubbleTimer: ReturnType<typeof setTimeout> | null = null;
	private streamRafId: number | null = null;

	constructor(apiUrl = DEFAULT_CHAT_API_URL, callbacks: ChatBotControllerCallbacks = {}) {
		this.apiUrl = apiUrl;
		this.callbacks = callbacks;
	}

	get animatedDots(): string {
		return '.'.repeat(this.dotCount);
	}

	get hasErrorState(): boolean {
		return (
			this.isServiceUnavailable ||
			this.messages.some((m) => Boolean(m.isServiceError || m.isTransientError))
		);
	}

	get canSubmit(): boolean {
		return (
			(this.inputText.trim().length > 0 || this.attachedFiles.length > 0) &&
			!this.isGenerating &&
			!this.isServiceUnavailable &&
			!this.isResetting
		);
	}

	get canClearHistory(): boolean {
		return (
			!this.isGenerating &&
			!this.isServiceUnavailable &&
			!this.isResetting &&
			this.messages.some((m) => m.role === 'user')
		);
	}

	setApiUrl(nextUrl: string) {
		this.apiUrl = nextUrl || DEFAULT_CHAT_API_URL;
	}

	setBotState(next: BotState) {
		this.botState = next;
		this.callbacks.onBotStateChange?.(next);
	}

	setInputText = (next: string): void => {
		this.inputText = next.length > this.maxLength ? next.slice(0, this.maxLength) : next;
	};

	showAttachmentError = (message: string): void => {
		this.clearAttachmentErrorTimer();
		this.attachmentError = message;
		this.attachmentErrorTimer = setTimeout(() => {
			this.attachmentErrorTimer = null;
			this.attachmentError = null;
		}, 4500);
	};

	dismissAttachmentError = (): void => {
		this.clearAttachmentErrorTimer();
		this.attachmentError = null;
	};

	private clearMobileBubbleTimer() {
		if (this.mobileBubbleTimer) {
			clearTimeout(this.mobileBubbleTimer);
			this.mobileBubbleTimer = null;
		}
	}

	dismissMobileBubble = (): void => {
		this.clearMobileBubbleTimer();
		this.callbacks.onMobileBubbleChange?.(null);
	};

	private emitMobileBubble(bubble: MobileBotBubble | null, autoHideMs?: number) {
		if (!isMobile.current || this.callbacks.isChatOpen?.()) {
			if (bubble !== null) return;
		}
		this.clearMobileBubbleTimer();
		this.callbacks.onMobileBubbleChange?.(bubble);
		if (bubble && autoHideMs && autoHideMs > 0) {
			this.mobileBubbleTimer = setTimeout(() => {
				this.mobileBubbleTimer = null;
				this.callbacks.onMobileBubbleChange?.(null);
			}, autoHideMs);
		}
	}

	private clearAttachmentErrorTimer() {
		if (this.attachmentErrorTimer) {
			clearTimeout(this.attachmentErrorTimer);
			this.attachmentErrorTimer = null;
		}
	}

	addFiles = (files: FileList | File[]): void => {
		const created = createAttachmentsFromFiles(files, (errMsg) => {
			this.showAttachmentError(errMsg);
		});
		if (created.length > 0) {
			this.attachedFiles = [...this.attachedFiles, ...created];
		}
	};

	removeAttachment = (id: string): void => {
		const target = this.attachedFiles.find((a) => a.id === id);
		if (target) {
			URL.revokeObjectURL(target.url);
		}
		this.attachedFiles = this.attachedFiles.filter((a) => a.id !== id);
	};

	private startDotAnimation() {
		if (this.dotTimer) return;
		this.dotTimer = setInterval(() => {
			this.dotCount = (this.dotCount % 3) + 1;
		}, 400);
	}

	private stopDotAnimation() {
		if (this.dotTimer) {
			clearInterval(this.dotTimer);
			this.dotTimer = null;
		}
		this.dotCount = 1;
	}

	private setStatus(status: string | null) {
		this.currentStatus = status;
		if (this.isGenerating && status) {
			this.startDotAnimation();
		} else {
			this.stopDotAnimation();
		}
	}

	clearRetryTimer() {
		if (this.retryTimer) {
			clearTimeout(this.retryTimer);
			this.retryTimer = null;
		}
	}

	clearHappyTimer() {
		if (this.happyTimer) {
			clearTimeout(this.happyTimer);
			this.happyTimer = null;
		}
	}

	triggerHappy(durationMs = 1000) {
		if (
			this.isServiceUnavailable ||
			this.isGenerating ||
			this.botState === 'thinking' ||
			this.botState === 'talking'
		) {
			return;
		}
		this.clearHappyTimer();
		this.setBotState('happy');
		this.happyTimer = setTimeout(() => {
			this.happyTimer = null;
			if (this.botState === 'happy') {
				this.setBotState(this.isServiceUnavailable ? 'sleepy' : 'idle');
			}
		}, durationMs);
	}

	private scheduleAutoRetry() {
		if (!this.isServiceUnavailable || this.retryTimer) return;
		const delay = RETRY_DELAYS_MS[Math.min(this.retryAttempt, RETRY_DELAYS_MS.length - 1)];
		this.retryAttempt += 1;
		this.retryTimer = setTimeout(() => {
			this.retryTimer = null;
			if (!this.isServiceUnavailable) return;
			void this.loadChatHistory();
		}, delay);
	}

	private handleServiceError(_errMsg?: string, _errCode?: string, status?: number | null) {
		this.clearHappyTimer();
		if (!this.isServiceUnavailable) {
			this.retryAttempt = 0;
		}
		this.isServiceUnavailable = true;
		this.serviceErrorStatus = typeof status === 'number' && status > 0 ? status : null;
		this.setBotState('sleepy');
		this.isGenerating = false;
		this.setStatus(null);

		// 가운데 에러 화면 대신 딘디가 직접 인사하듯 안내 메시지를 1회 표시 (재시도 실패 시 시간 갱신)
		const nowTime = getCurrentTime();
		const hasNotice = this.messages.some((m) => m.isServiceError);
		if (hasNotice) {
			this.messages = this.messages.map((m) =>
				m.isServiceError ? { ...m, time: nowTime } : m
			);
		} else {
			this.messages = [
				...this.messages,
				{
					id: 'bot-service-error',
					role: 'bot',
					text: SERVICE_UNAVAILABLE_MESSAGE,
					time: nowTime,
					isDone: true,
					isServiceError: true
				}
			];
		}

		this.scheduleAutoRetry();
		void this.callbacks.onScrollToBottom?.();
	}

	private applyHistoryResponse(data: ChatHistoryResponse, isOpen = false) {
		const wrappedResult = (data as unknown as { result?: { messages?: unknown[] } })?.result;
		const rawMessages =
			wrappedResult && Array.isArray(wrappedResult.messages)
				? (wrappedResult.messages as Record<string, unknown>[])
				: data && Array.isArray(data.messages)
					? (data.messages as unknown as Record<string, unknown>[])
					: [];

		if (rawMessages.length > 0 || (data && Array.isArray(data.messages))) {
			this.messages = rawMessages.map((m, mIdx) => {
				const rawAttachments = Array.isArray(m.attachments) ? m.attachments : [];
				const normalizedAttachments: ChatAttachment[] = rawAttachments.map(
					(att: Record<string, unknown>, aIdx: number) => {
						const fileName = String(att.name || att.file_name || '첨부파일');
						const mediaType = String(att.type || att.media_type || '');
						const fileUrl = String(att.url || att.file_uri || '');
						const fileSize = typeof att.size === 'number' ? att.size : 0;
						const media = detectMediaCategoryFromMeta(fileName, mediaType);

						return {
							id: String(att.id || `hist-att-${m.id || mIdx}-${aIdx}`),
							name: fileName,
							size: fileSize,
							type: mediaType,
							url: fileUrl,
							file_uri: String(att.file_uri || fileUrl),
							media_type: mediaType,
							category: media.category,
							isImage: media.isImage,
							isAudio: media.isAudio,
							isVideo: media.isVideo,
							isDocument: media.isDocument
						};
					}
				);

				const rawRole = String(m.role || 'bot').toLowerCase();
				const role: 'bot' | 'user' = rawRole === 'user' || rawRole === 'human' ? 'user' : 'bot';
				const rawActions: ChatActionPayload[] | undefined =
					Array.isArray(m.actions) && m.actions.length > 0
						? (m.actions as ChatActionPayload[])
						: m.action && typeof m.action === 'object'
							? [m.action as ChatActionPayload]
							: undefined;

				return {
					id: String(m.id || `hist-msg-${mIdx}`),
					role,
					text: String(m.text || m.content || ''),
					action: rawActions?.[0] ?? null,
					actions: rawActions,
					attachments: normalizedAttachments,
					isDone: true,
					time: String(m.time || getCurrentTime())
				};
			});
			this.hasTruncatedNotice = !!data.has_truncated;
			this.hasInitiatedGreeting = true;
			if (isOpen) {
				void this.callbacks.onScrollToBottom?.(false);
				setTimeout(() => void this.callbacks.onScrollToBottom?.(false), 80);
				setTimeout(() => void this.callbacks.onScrollToBottom?.(false), 280);
			}
		}
	}

	async loadChatHistory(isOpen = false): Promise<void> {
		if (this.isLoadingHistory) return;
		this.isLoadingHistory = true;
		try {
			const data = await fetchChatHistory(this.apiUrl);

			this.isServiceUnavailable = false;
			this.serviceErrorStatus = null;
			this.clearRetryTimer();
			this.retryAttempt = 0;
			if (!this.isGenerating && this.botState === 'sleepy') {
				this.setBotState('idle');
			}

			this.applyHistoryResponse(data, isOpen);
		} catch (err: unknown) {
			const e = err as { message?: string; code?: string; status?: number };
			console.warn('[ChatBot] 대화 기록 조회 실패:', e?.message, e?.code, e?.status);
			this.handleServiceError(
				e?.message,
				e?.code,
				typeof e?.status === 'number' ? e.status : null
			);
		} finally {
			this.isLoadingHistory = false;
			this.isHistoryLoaded = true;
		}
	}

	/** 대화 내역 수동 새로고침 (모바일 당겨서 새로고침 · PC 헤더 새로고침 버튼) */
	refreshChatHistory = async (isOpen = false): Promise<void> => {
		if (this.isGenerating || this.isRefreshing) return;
		this.isRefreshing = true;
		const startedAt = Date.now();
		this.clearRetryTimer();
		this.retryAttempt = 0;
		try {
			await this.loadChatHistory(isOpen);
		} finally {
			const elapsed = Date.now() - startedAt;
			if (elapsed < 220) {
				await new Promise((resolve) => setTimeout(resolve, 220 - elapsed));
			}
			this.isRefreshing = false;
		}
	};

	requestClearChatHistory = async (isOpen = false): Promise<boolean> => {
		if (!this.canClearHistory) return false;
		const confirmed = await alertDialog.confirm({
			title: '새 대화를 시작할까요?',
			description: '현재 대화 기록이 초기화되고 처음부터 다시 대화를 시작합니다.',
			confirmText: '초기화',
			cancelText: '취소',
			variant: 'danger',
			closeOnOverlay: true
		});
		if (!confirmed) return false;
		return this.clearChatHistory(isOpen);
	};

	async clearChatHistory(isOpen = false): Promise<boolean> {
		if (this.isGenerating || this.isResetting) return false;
		this.isResetting = true;
		this.clearRetryTimer();
		this.retryAttempt = 0;
		this.dismissAttachmentError();

		try {
			const data = await deleteChatHistory(this.apiUrl);
			this.isServiceUnavailable = false;
			this.serviceErrorStatus = null;
			this.hasTruncatedNotice = false;
			this.applyHistoryResponse(data, isOpen);
			this.triggerHappy(900);
			return true;
		} catch (err: unknown) {
			console.warn('[ChatBot] 서버 대화 초기화 실패, 로컬 초기화로 대체:', err);
			this.messages = [];
			this.hasTruncatedNotice = false;
			this.hasInitiatedGreeting = false;
			if (isOpen) {
				await this.loadChatHistory(true);
			}
			return false;
		} finally {
			this.isResetting = false;
		}
	}

	stopGeneration = (): void => {
		if (!this.isGenerating) return;
		this.onAbortActiveStream?.();
		this.abortCtrl?.abort();
	};

	retryMessage = async (botMsgId: string): Promise<void> => {
		if (this.isGenerating || this.isServiceUnavailable) return;
		const target = this.messages.find((m) => m.id === botMsgId);
		if (!target?.retryPayload) return;

		const { text, attachments } = target.retryPayload;
		// 재시도 대상 메시지 및 연결된 실패 턴 정리
		this.messages = this.messages.filter((m) => m.id !== botMsgId && !m.isTransientError);
		if (attachments && attachments.length > 0) {
			this.attachedFiles = [...attachments];
		}
		await this.sendMessage(text);
	};

	applyBgmAction = (action: ChatActionPayload): boolean => {
		const actionName = String(action?.action ?? '').toLowerCase();
		if (actionName === 'stop_bgm') {
			bgm.pause();
			return true;
		}
		if (actionName === 'start_bgm') {
			bgm.play();
			return true;
		}
		return actionName.includes('bgm');
	};

	handleActionClick = (action: ChatActionPayload): void => {
		this.applyBgmAction(action);
	};

	async sendMessage(textToSend?: string): Promise<boolean> {
		let text = (textToSend ?? this.inputText).trim();
		const currentAttachments = [...this.attachedFiles];

		if ((!text && currentAttachments.length === 0) || this.isGenerating) return false;

		if (text.length > this.maxLength) text = text.slice(0, this.maxLength);

		this.inputText = '';
		this.attachedFiles = [];

		// 이전 대화 시도에서 표시된 일시적 AI 시스템 오류 안내 메시지는 재시도 시 제거
		const cleanedMessages = this.messages.filter((m) => !m.isTransientError);

		const userMsgId = 'user-' + Date.now();
		this.messages = [
			...cleanedMessages,
			{
				id: userMsgId,
				role: 'user',
				text,
				attachments: currentAttachments,
				time: getCurrentTime(),
				isDone: true
			}
		];

		const botMsgId = 'bot-' + Date.now();
		let stepSeq = 0;

		const updateBotMessage = (updater: (m: ChatMessage) => ChatMessage) => {
			for (let i = this.messages.length - 1; i >= 0; i--) {
				if (this.messages[i].id === botMsgId) {
					this.messages[i] = updater(this.messages[i]);
					return;
				}
			}
		};

		const setBotMessageText = (nextText: string) => {
			for (let i = this.messages.length - 1; i >= 0; i--) {
				if (this.messages[i].id === botMsgId) {
					// Svelte 5 세밀 프록시 인플레이스 갱신: 전체 messages 배열 복제 및 목록 재평가 차단
					this.messages[i].text = nextText;
					return;
				}
			}
		};

		const pushBotStep = (
			rawLabel: string,
			kind: 'upload' | 'thinking' | 'tool_calling' = 'thinking',
			_tool?: string,
			detail?: string | string[]
		) => {
			const label = cleanStepLabel(rawLabel) || '답변을 생각하고 있어요';
			const extraLines = normalizeDetailLines(detail);

			updateBotMessage((m) => {
				const prevSteps: AgentStep[] = m.steps ? [...m.steps] : [];
				const last = prevSteps[prevSteps.length - 1];

				if (last && last.status === 'running' && last.label === label) {
					const mergedDetail = [...(last.detail ?? [])];
					for (const line of extraLines) {
						if (!mergedDetail.includes(line)) mergedDetail.push(line);
					}
					prevSteps[prevSteps.length - 1] = {
						...last,
						kind: kind === 'tool_calling' ? 'tool_calling' : last.kind,
						detail: mergedDetail.length > 0 ? mergedDetail : undefined
					};
				} else {
					const completed: AgentStep[] = prevSteps.map((s) =>
						s.status === 'running' ? { ...s, status: 'done' } : s
					);
					completed.push({
						id: `${botMsgId}-step-${++stepSeq}`,
						label,
						status: 'running',
						kind,
						detail: extraLines.length > 0 ? extraLines : undefined
					});
					prevSteps.length = 0;
					prevSteps.push(...completed);
				}

				const shouldShow =
					Boolean(m.showSteps) ||
					kind === 'tool_calling' ||
					prevSteps.length >= 2 ||
					extraLines.length > 0;

				return { ...m, steps: prevSteps, showSteps: shouldShow };
			});
		};

		const finalizeBotSteps = (endStatus: 'done' | 'error') => {
			updateBotMessage((m) => {
				if (!m.steps || m.steps.length === 0) return m;
				const hasRunning = m.steps.some((s) => s.status === 'running');
				if (!hasRunning) return m;
				return {
					...m,
					steps: m.steps.map((s) => (s.status === 'running' ? { ...s, status: endStatus } : s))
				};
			});
		};

		this.messages = [
			...this.messages,
			{
				id: botMsgId,
				role: 'bot',
				text: '',
				time: '',
				isDone: false,
				action: null,
				steps: [],
				showSteps: false
			}
		];

		this.setBotState('thinking');
		this.isGenerating = true;
		this.setStatus('답변을 생각하고 있어요...');
		await this.callbacks.onScrollToBottom?.();

		if (this.abortCtrl) {
			this.abortCtrl.abort();
		}
		this.abortCtrl = new AbortController();

		let accumulatedText = '';
		let displayedLen = 0;
		let streamDone = false;
		let streamErrored = false;
		let userAborted = false;
		let doneStatus: string | null = null;
		const uiControlState: { pending: { steps: AiUiStep[]; awaitResult: boolean } | null } = {
			pending: null
		};
		const pendingActions: ChatActionPayload[] = [];
		let resolveDrain: (() => void) | null = null;

		const reducedMotion = prefersReducedMotion();

		const finishDisplayedMessage = () => {
			this.stopStreamPacer();
			if (!this.isServiceUnavailable) {
				this.setBotState('idle');
			}
			this.isGenerating = false;
			this.setStatus(null);
			finalizeBotSteps(doneStatus === 'timeout' || doneStatus === 'limit_exceeded' ? 'error' : 'done');

			const isEarlyStop = doneStatus === 'timeout' || doneStatus === 'limit_exceeded';
			if (isEarlyStop) {
				this.messages = this.messages.map((m) => {
					if (m.id === userMsgId) {
						return { ...m, isTransientError: true };
					}
					if (m.id === botMsgId) {
						return {
							...m,
							text: accumulatedText || m.text,
							time: getCurrentTime(),
							isDone: true,
							action: pendingActions[0] ?? null,
							actions: pendingActions.length > 0 ? [...pendingActions] : undefined,
							isTransientError: true,
							isRetryable: true,
							retryPayload: {
								text,
								attachments: currentAttachments.length > 0 ? currentAttachments : undefined
							}
						};
					}
					return m;
				});
			} else {
				updateBotMessage((m) => ({
					...m,
					text: accumulatedText || m.text,
					time: getCurrentTime(),
					isDone: true,
					action: pendingActions[0] ?? null,
					actions: pendingActions.length > 0 ? [...pendingActions] : undefined
				}));
			}
			const finalText = accumulatedText || '';
			if (finalText && isMobile.current && !this.callbacks.isChatOpen?.()) {
				const plain = toPlainBubbleText(finalText);
				if (plain) {
					this.emitMobileBubble({ text: plain, thinking: false }, 7500);
				}
			}

			void this.callbacks.onScrollToBottom?.();
			resolveDrain?.();
			resolveDrain = null;
		};

		this.onAbortActiveStream = () => {
			userAborted = true;
			streamErrored = true;
			this.stopStreamPacer();
			finalizeBotSteps('error');
			const partialText = accumulatedText.trim();
			this.messages = this.messages.map((m) => {
				if (m.id === userMsgId && !partialText) {
					return { ...m, isTransientError: true };
				}
				if (m.id === botMsgId) {
					return {
						...m,
						text: partialText || ABORTED_EMPTY_MESSAGE,
						time: getCurrentTime(),
						isDone: true,
						isAborted: true,
						isTransientError: !partialText,
						isRetryable: true,
						retryPayload: {
							text,
							attachments: currentAttachments.length > 0 ? currentAttachments : undefined
						}
					};
				}
				return m;
			});
			this.isGenerating = false;
			this.setStatus(null);
			if (!this.isServiceUnavailable) {
				this.setBotState('idle');
			}
			resolveDrain?.();
			resolveDrain = null;
		};

		const stepReveal = () => {
			this.streamRafId = null;
			if (streamErrored) {
				resolveDrain?.();
				resolveDrain = null;
				return;
			}

			const remaining = accumulatedText.length - displayedLen;
			if (remaining > 0) {
				// 백로그 길이에 따라 자연스럽게 속도 조절 (짧으면 1~2자/프레임, 길면 부드럽게 가속)
				const step = reducedMotion
					? remaining
					: remaining > 90
						? Math.ceil(remaining * 0.14)
						: remaining > 32
							? 3
							: remaining > 12
								? 2
								: 1;
				displayedLen = Math.min(accumulatedText.length, displayedLen + step);
				const revealed = accumulatedText.slice(0, displayedLen);
				setBotMessageText(revealed);
				if (isMobile.current && !this.callbacks.isChatOpen?.()) {
					const plain = toPlainBubbleText(revealed);
					if (plain) {
						this.emitMobileBubble({ text: plain, thinking: false });
					}
				}
				void this.callbacks.onScrollToBottom?.(false);
			}

			if (displayedLen < accumulatedText.length) {
				this.streamRafId = requestAnimationFrame(stepReveal);
			} else if (streamDone) {
				finishDisplayedMessage();
			}
		};

		const scheduleReveal = () => {
			if (reducedMotion || typeof requestAnimationFrame === 'undefined') {
				displayedLen = accumulatedText.length;
				updateBotMessage((m) => ({ ...m, text: accumulatedText }));
				void this.callbacks.onScrollToBottom?.(false);
				if (streamDone) finishDisplayedMessage();
				return;
			}
			if (this.streamRafId === null) {
				this.streamRafId = requestAnimationFrame(stepReveal);
			}
		};

		try {
			let uploadedAttachments: ChatUploadAttachment[] = [];

			if (currentAttachments.length > 0) {
				const uploadLabel =
					currentAttachments.length === 1
						? '파일을 업로드하고 있어요...'
						: `${currentAttachments.length}개의 파일을 업로드하고 있어요...`;
				this.setStatus(uploadLabel);
				pushBotStep(
					uploadLabel,
					'upload',
					undefined,
					currentAttachments.map((a) => a.name).filter(Boolean)
				);
				await this.callbacks.onScrollToBottom?.();

				const uploadPromises = currentAttachments.map(async (att) => {
					if (att.file_uri) {
						return {
							file_uri: att.file_uri,
							file_name: att.name,
							media_type: att.media_type || att.type
						};
					}
					if (att.rawFile) {
						const res = await uploadChatFile(att.rawFile, this.apiUrl);
						att.file_uri = res.file_uri;
						att.media_type = res.media_type;
						return res;
					}
					return null;
				});

				const results = await Promise.all(uploadPromises);
				uploadedAttachments = results.filter((item): item is ChatUploadAttachment => item !== null);
				this.setStatus('답변을 생각하고 있어요...');
				pushBotStep('답변을 생각하고 있어요', 'thinking');
			}

			const buildClientContext = (): ChatClientContext => {
				const mobile = isMobile.current;
				const fm = catalogFeed.feedMode;
				const feedMode: ChatClientContext['feed_mode'] =
					fm === 'recommend' || fm === 'popular' || fm === 'follow' || fm === 'all'
						? fm
						: undefined;
				const livePath =
					(typeof window !== 'undefined' ? window.location.pathname : page.url?.pathname) || '/';
				return {
					nickname: auth.user?.nickname ?? null,
					current_path: livePath,
					device: mobile ? 'mobile' : 'pc',
					chat_presentation: mobile ? 'fullscreen_pane' : 'floating_panel',
					bgm_playing: bgm.isPlaying,
					feed_mode: feedMode
				};
			};

			const streamCallbacks = {
				onStatus: (
					msg: string,
					statusType?: 'thinking' | 'tool_calling',
					tool?: string,
					detail?: string | string[]
				) => {
					this.setBotState('thinking');
					this.setStatus(msg);
					pushBotStep(msg, statusType ?? 'thinking', tool, detail);
					void this.callbacks.onScrollToBottom?.();
				},
				onDelta: (chunk: string) => {
					if (this.currentStatus) this.setStatus(null);
					finalizeBotSteps('done');
					if (this.isServiceUnavailable) {
						this.isServiceUnavailable = false;
						this.serviceErrorStatus = null;
						this.clearRetryTimer();
						this.retryAttempt = 0;
					}
					this.setBotState('talking');
					accumulatedText += chunk;
					scheduleReveal();
				},
				onAction: (action: ChatActionPayload) => {
					if (this.applyBgmAction(action)) return;
					if (action?.action === 'ui_sequence' && Array.isArray(action.steps)) {
						uiControlState.pending = {
							steps: action.steps as AiUiStep[],
							awaitResult: Boolean(action.await_result)
						};
						return;
					}
					const sig = JSON.stringify(action);
					if (!pendingActions.some((a) => JSON.stringify(a) === sig)) {
						pendingActions.push(action);
					}
				},
				onDone: (payload?: any) => {
					if (userAborted) return;
					doneStatus = typeof payload?.status === 'string' ? payload.status : null;
					// 프론트 UI 조작 후 자동 결과 보고 대기 중이면 여기서 종료하지 않고 thinking 유지
					if (doneStatus === 'awaiting_client_action' && uiControlState.pending) {
						this.setBotState('thinking');
						this.setStatus('화면을 직접 조작하고 있어요...');
						return;
					}
					streamDone = true;
					if (displayedLen >= accumulatedText.length || reducedMotion) {
						finishDisplayedMessage();
					} else {
						scheduleReveal();
					}
				},
				onError: (errMsg: string, errCode?: string, status?: number, isStreamError?: boolean) => {
					if (userAborted) return;
					streamErrored = true;
					this.stopStreamPacer();
					console.error('[ChatBot] 백엔드 오류:', errMsg, errCode, status, { isStreamError });
					finalizeBotSteps('error');
					if (isServerOutageError(errCode, status ?? null, Boolean(isStreamError))) {
						this.messages = accumulatedText
							? this.messages.map((m) =>
								m.id === botMsgId
									? {
										...m,
										text: accumulatedText,
										time: getCurrentTime(),
										isDone: true
									}
									: m
							)
							: this.messages.filter((m) => m.id !== botMsgId);
						this.handleServiceError(errMsg, errCode, status ?? null);
						return;
					}

					this.isGenerating = false;
					this.setStatus(null);
					this.setBotState('idle');
					this.messages = this.messages.map((m) => {
						if (m.id === userMsgId) {
							return { ...m, isTransientError: true };
						}
						if (m.id === botMsgId) {
							return {
								...m,
								text: accumulatedText
									? `${accumulatedText}\n\n${TRANSIENT_AI_ERROR_MESSAGE}`
									: TRANSIENT_AI_ERROR_MESSAGE,
								time: getCurrentTime(),
								isDone: true,
								isTransientError: true,
								isRetryable: true,
								retryPayload: {
									text,
									attachments: currentAttachments.length > 0 ? currentAttachments : undefined
								}
							};
						}
						return m;
					});
					void this.callbacks.onScrollToBottom?.();
				}
			};

			await streamAIChat({
				message: text,
				attachments: uploadedAttachments.length > 0 ? uploadedAttachments : undefined,
				clientContext: buildClientContext(),
				apiUrl: this.apiUrl,
				signal: this.abortCtrl.signal,
				...streamCallbacks
			});

			// 프론트 UI 조작 실행 -> 완료/중단/실패 결과를 자동으로 서버에 보고 (실패 시 최대 2회 자동 재시도 허용)
			let uiAttempt = 0;
			const maxUiAttempts = 3;
			let ranUiSequence = false;
			while (uiControlState.pending && !streamErrored && !userAborted && uiAttempt < maxUiAttempts) {
				const uiSeq = uiControlState.pending;
				uiControlState.pending = null;
				uiAttempt += 1;
				ranUiSequence = true;

				this.setBotState('thinking');
				this.setStatus(
					uiAttempt === 1 ? '화면을 직접 조작하고 있어요...' : '화면을 다시 시도하고 있어요...'
				);
				const uiResult = await aiUiDriver.runSequence(uiSeq.steps, {
					closeChat: () => this.callbacks.onOpenChange?.(false)
				});

				if (uiSeq.awaitResult && !userAborted) {
					doneStatus = null;
					this.setBotState('thinking');
					const willMaybeRetry = uiResult.status === 'failed' && uiAttempt < maxUiAttempts;
					const statusMsg = willMaybeRetry
						? '실패 원인을 확인해 다시 시도하고 있어요...'
						: '조작 결과를 정리하고 있어요...';
					this.setStatus(statusMsg);
					if (isMobile.current && !this.callbacks.isChatOpen?.()) {
						this.emitMobileBubble({ text: statusMsg, thinking: true });
					}
					pushBotStep(
						uiResult.status === 'completed'
							? '화면 조작 완료'
							: uiResult.status === 'aborted'
								? '화면 조작 중단됨'
								: uiAttempt < maxUiAttempts
									? '화면 조작 실패 (재시도 확인 중)'
									: '화면 조작 일부 실패',
						'tool_calling',
						'control_ui',
						uiResult.details
					);

					await streamAIChat({
						message: '',
						actionResult: { ...uiResult, attempt: uiAttempt },
						clientContext: buildClientContext(),
						apiUrl: this.apiUrl,
						signal: this.abortCtrl.signal,
						...streamCallbacks
					});
				}
			}

			// PC는 우측 하단 작은 패널이라 다시 펼쳐도 본문을 가리지 않지만,
			// 모바일은 전체 화면 챗봇이라 방금 이동한 화면을 가리지 않도록 닫힌 상태를 유지하고
			// 상단 헤더 AI 얼굴 아래 작은 말풍선으로 마무리 안내를 표시한다.
			if (ranUiSequence && !isMobile.current) {
				this.callbacks.onOpenChange?.(true);
				void this.callbacks.onScrollToBottom?.(false);
			}

			// SSE가 먼저 종료되었더라도 남은 글자 타이핑 페이싱이 끝날 때까지 자연스럽게 대기
			if (!streamErrored && !userAborted && displayedLen < accumulatedText.length && !reducedMotion) {
				streamDone = true;
				await new Promise<void>((resolve) => {
					resolveDrain = resolve;
					scheduleReveal();
				});
			}
		} catch (networkErr: unknown) {
			if (userAborted) {
				return true;
			}
			streamErrored = true;
			this.stopStreamPacer();
			const err = networkErr as { message?: string; code?: string; status?: number };
			console.error('[ChatBot] 처리 중 예외 발생:', networkErr);
			finalizeBotSteps('error');
			this.messages = accumulatedText
				? this.messages.map((m) =>
					m.id === botMsgId
						? {
							...m,
							text: accumulatedText,
							time: getCurrentTime(),
							isDone: true
						}
						: m
				)
				: this.messages.filter((m) => m.id !== botMsgId);
			this.handleServiceError(
				err?.message,
				err?.code || 'SERVICE_UNAVAILABLE',
				typeof err?.status === 'number' ? err.status : null
			);
		} finally {
			this.onAbortActiveStream = null;
			this.stopStreamPacer();
			this.isGenerating = false;
			this.setStatus(null);
			if (!this.isServiceUnavailable) {
				this.setBotState('idle');
			}
			await this.callbacks.onScrollToBottom?.();
		}

		return true;
	}

	private stopStreamPacer() {
		if (this.streamRafId !== null && typeof cancelAnimationFrame !== 'undefined') {
			cancelAnimationFrame(this.streamRafId);
			this.streamRafId = null;
		}
	}

	cleanup() {
		this.clearRetryTimer();
		this.clearHappyTimer();
		this.clearAttachmentErrorTimer();
		this.clearMobileBubbleTimer();
		this.stopDotAnimation();
		this.stopStreamPacer();
		this.onAbortActiveStream = null;
		this.abortCtrl?.abort();
		this.abortCtrl = null;
	}
}
