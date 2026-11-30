/**
 * Utility and Helper Functions
 */

/**
 * Escape HTML special characters for Telegram HTML mode
 * @param {string} str
 * @returns {string}
 */
function escapeHtml(str) {
  if (!str) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/**
 * Format remaining cooldown duration into "Xh Ym left"
 * @param {number} remainingMs
 * @returns {string}
 */
function formatCooldown(remainingMs) {
  if (remainingMs <= 0) return '0m left';
  const totalMinutes = Math.ceil(remainingMs / (60 * 1000));
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;

  if (hours > 0) {
    return `${hours}h ${minutes}m left`;
  }
  return `${minutes}m left`;
}

/**
 * Format category key to human-readable label
 * @param {string} category
 * @returns {string}
 */
function formatCategory(category) {
  switch (category) {
    case 'long':
      return '🎬 Long Lectures';
    case 'short':
      return '⚡ Short Classes';
    case 'images':
      return '🖼️ Image Diagrams';
    default:
      return category;
  }
}

/**
 * Pad a number with leading zeroes (default 2 digits)
 * @param {number|string} num
 * @param {number} size
 * @returns {string}
 */
function padDigits(num, size = 2) {
  return String(num ?? 0).padStart(size, '0');
}

module.exports = {
  escapeHtml,
  formatCooldown,
  formatCategory,
  padDigits
};
