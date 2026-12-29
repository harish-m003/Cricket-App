import { Platform } from 'react-native';
import { create } from 'zustand';

type Tone = 'success' | 'error' | 'info';
interface ConfirmOptions { title: string; message?: string; confirm: string; cancel?: string; danger?: boolean }

interface UiState {
  toast: { id: number; text: string; tone: Tone } | null;
  dialog: (ConfirmOptions & { resolve: (yes: boolean) => void }) | null;
  /** Used instead of the animated drawer when the system asks for reduced motion. */
  staticSidebar: boolean;
}
export const useUi = create<UiState>(() => ({ toast: null, dialog: null, staticSidebar: false }));

let n = 0;
let timer: ReturnType<typeof setTimeout>;
export function toast(text: string, tone: Tone = 'success') {
  clearTimeout(timer);
  useUi.setState({ toast: { id: ++n, text, tone } });
  timer = setTimeout(() => useUi.setState({ toast: null }), tone === 'error' ? 5000 : 2800);
}

let sheetClosedAt = 0;
export const noteSheetClosed = () => {
  sheetClosedAt = Date.now();
};

/** Opens something else once the current sheet has gone. iOS drops a modal presented while another is closing. */
export const afterSheet = (open: () => void) => (Platform.OS === 'ios' ? setTimeout(open, 450) : open());

/** Asks the user to confirm and resolves to their answer. */
export async function confirm(options: ConfirmOptions): Promise<boolean> {
  // iOS drops a modal that is presented while another is still closing.
  const wait = Platform.OS === 'ios' ? 450 - (Date.now() - sheetClosedAt) : 0;
  if (wait > 0) await new Promise((r) => setTimeout(r, wait));
  // A double tap must not replace, or answer, a question that is already on screen.
  if (useUi.getState().dialog) return false;
  return new Promise((resolve) => {
    useUi.setState({
      dialog: {
        ...options,
        resolve: (yes) => {
          useUi.setState({ dialog: null });
          resolve(yes);
        },
      },
    });
  });
}
