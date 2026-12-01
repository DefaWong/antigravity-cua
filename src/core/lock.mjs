// Exclusive file locks on macOS using kernel flock via open(2) O_EXLOCK.
// Builtins come from process.getBuiltinModule: macos_host.mjs and platforms.mjs share this on the launch path.
const fs = process.getBuiltinModule('node:fs');

/** open(2) flag that takes flock(LOCK_EX) atomically with the open (macOS). */
export const O_EXLOCK = 0x20;

/**
 * Open `path` (created 0600) holding an exclusive flock, or return null while another descriptor holds it.
 * Closing the descriptor releases the lock.
 */
export function tryExclusiveOpen(path, flags = fs.constants.O_RDWR) {
  const { O_CREAT, O_NOFOLLOW, O_NONBLOCK } = fs.constants;
  try {
    return fs.openSync(path, flags | O_CREAT | O_NOFOLLOW | O_EXLOCK | O_NONBLOCK, 0o600);
  } catch (error) {
    if (error.code === 'EAGAIN' || error.code === 'EWOULDBLOCK') return null;
    throw error;
  }
}

/**
 * One non-blocking attempt to acquire the lock at `path`: returns a release function, or null if held.
 */
export function tryAcquire(path) {
  const fd = tryExclusiveOpen(path);
  if (fd === null) return null;
  return () => fs.closeSync(fd);
}
