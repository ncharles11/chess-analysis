/** Saves a Blob as a file through a temporary object URL. */
export function downloadBlob(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  link.click();
  // Revoke after the click has been dispatched (some browsers read the URL asynchronously).
  setTimeout(() => {
    URL.revokeObjectURL(url);
  }, 0);
}
