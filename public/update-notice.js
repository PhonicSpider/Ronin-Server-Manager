// What the sidebar's update button says, or null while there is nothing to tell.
export function updateNotice(status, { version, percent } = {}, showing) {
    if (status === 'available') return { label: `⬇ Update to v${version}`, busy: false };
    if (status === 'downloading') return { label: `Downloading… ${percent ?? 0}%`, busy: true };
    if (status === 'downloaded') return { label: '⟳ Restart to update', busy: false };
    if (!showing) return null;
    if (status === 'error') return { label: 'Update failed. Try again', busy: false };
    return status === 'checking' ? { label: 'Checking…', busy: true } : null;
}
