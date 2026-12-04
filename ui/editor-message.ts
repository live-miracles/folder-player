// The message the playlist editor shows instead of a playlist: no folder chosen yet, a folder
// being opened, a folder that can't be opened, or a container with no playlist of its own.

const messageBox = document.getElementById('editor-message')!;
const messageTitle = document.getElementById('editor-message-title')!;
const messageBody = document.getElementById('editor-message-body')!;
const messageButton = document.getElementById('editor-message-btn') as HTMLButtonElement;
const messageIcon = document.getElementById('editor-message-icon')!;

export type EditorMessage = {
    icon: string; // a Lucide icon name
    title: string;
    body: string;
    button?: { label: string; onClick: () => void };
};

export function showEditorMessage({ icon, title, body, button }: EditorMessage) {
    // lucide swaps the <i> for an <svg>, so put a fresh <i> back to draw the new icon
    const fresh = document.createElement('i');
    fresh.id = 'editor-message-icon';
    fresh.className = messageIcon.getAttribute('class') ?? '';
    fresh.setAttribute('data-lucide', icon);
    document.getElementById('editor-message-icon')!.replaceWith(fresh);

    messageTitle.textContent = title;
    messageBody.textContent = body;
    messageBody.classList.toggle('hidden', body === '');
    messageButton.classList.toggle('hidden', !button);
    messageButton.textContent = button?.label ?? '';
    messageButton.onclick = button?.onClick ?? null;
    messageBox.classList.remove('hidden');
    (window as any).lucide?.createIcons();
}

export function hideEditorMessage() {
    messageBox.classList.add('hidden');
}
