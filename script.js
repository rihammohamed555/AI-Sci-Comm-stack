const form = document.getElementById('draft-form');
const urlInput = document.getElementById('profile-url');
const urlError = document.getElementById('url-error');
const focusSelect = document.getElementById('focus');
const focusLabel = document.getElementById('focus-label');
const result = document.getElementById('result');

// Keep the button text in sync with the chosen focus.
focusSelect.addEventListener('change', () => {
  focusLabel.textContent = focusSelect.value;
});

function isValidUrl(value) {
  try {
    const url = new URL(value);
    return url.protocol === 'http:' || url.protocol === 'https:';
  } catch {
    return false;
  }
}

function showError(message) {
  urlError.textContent = message;
  urlError.classList.add('visible');
  urlInput.classList.add('invalid');
}

function clearError() {
  urlError.textContent = '';
  urlError.classList.remove('visible');
  urlInput.classList.remove('invalid');
}

urlInput.addEventListener('input', clearError);

form.addEventListener('submit', (event) => {
  event.preventDefault();
  const url = urlInput.value.trim();

  if (!url) {
    showError('Please enter a profile URL.');
    return;
  }
  if (!isValidUrl(url)) {
    showError('Please enter a valid URL starting with http:// or https://');
    return;
  }
  clearError();

  // Placeholder: AI drafting will be connected here later.
  result.replaceChildren();
  const line1 = document.createElement('p');
  line1.append('Request received: a first draft of a script on ');
  const strong = document.createElement('strong');
  strong.textContent = focusSelect.value;
  line1.append(strong, ' for ');
  const link = document.createElement('a');
  link.href = url;
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  link.textContent = url;
  line1.append(link, '.');

  const line2 = document.createElement('p');
  line2.textContent = 'AI drafting is not connected yet. This is a frontend preview only.';

  result.append(line1, line2);
  result.hidden = false;
});
