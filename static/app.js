/* Original bytes go directly to object storage. No media transformation. */
const csrf = () => document.querySelector('[name=csrfmiddlewaretoken]')?.value || decodeURIComponent(document.cookie.split('; ').find(x => x.startsWith('csrftoken='))?.split('=')[1] || '');
async function postJSON(url, data = {}) {
  let response;
  try {
    response = await fetch(url, {method: 'POST', credentials: 'same-origin', headers: {'Content-Type': 'application/json', 'X-CSRFToken': csrf()}, body: JSON.stringify(data)});
  } catch (_error) {
    throw new Error('The server could not be reached. Check your connection and try again.');
  }
  const body = await response.json().catch(() => null);
  if (!response.ok) {
    throw new Error(body?.error || `The server could not complete the request (${response.status}). Please try again.`);
  }
  if (!body) throw new Error('The server returned an invalid response. Please try again.');
  return body;
}

document.querySelectorAll('[data-digit-restricted]').forEach((field) => {
  const warning = document.getElementById(field.getAttribute('aria-describedby'));
  let lastValidValue = field.value;
  const hasRestrictedDigits = value => /\d{6,}/.test(value);
  const showWarning = () => {
    field.classList.add('message-number-invalid');
    field.setAttribute('aria-invalid', 'true');
    if (warning) warning.hidden = false;
  };
  const clearWarning = () => {
    field.classList.remove('message-number-invalid');
    field.removeAttribute('aria-invalid');
    if (warning) warning.hidden = true;
  };
  const prospectiveValue = text => (
    field.value.slice(0, field.selectionStart) + text + field.value.slice(field.selectionEnd)
  );
  field.addEventListener('beforeinput', (event) => {
    if (!event.inputType.startsWith('insert') || event.data === null) return;
    if (hasRestrictedDigits(prospectiveValue(event.data))) {
      event.preventDefault();
      showWarning();
    }
  });
  field.addEventListener('paste', (event) => {
    const text = event.clipboardData?.getData('text') || '';
    if (hasRestrictedDigits(prospectiveValue(text))) {
      event.preventDefault();
      showWarning();
    }
  });
  field.addEventListener('input', () => {
    if (hasRestrictedDigits(field.value)) {
      field.value = lastValidValue;
      showWarning();
      return;
    }
    lastValidValue = field.value;
    clearWarning();
  });
  field.form?.addEventListener('submit', (event) => {
    if (!hasRestrictedDigits(field.value)) return;
    event.preventDefault();
    showWarning();
    field.focus();
  });
});

document.querySelectorAll('[data-faq-editor]').forEach((editor) => {
  const list = editor.querySelector('[data-faq-list]');
  const total = editor.querySelector('[name="faqs-TOTAL_FORMS"]');
  const syncOrder = () => [...list.querySelectorAll('[data-faq-item]')].forEach((item, index) => {
    const order = item.querySelector('[name$="-ORDER"]');
    if (order) order.value = index + 1;
  });
  const bind = (item) => {
    item.querySelector('[data-move-up]').addEventListener('click', () => { if (item.previousElementSibling) list.insertBefore(item, item.previousElementSibling); syncOrder(); });
    item.querySelector('[data-move-down]').addEventListener('click', () => { if (item.nextElementSibling) list.insertBefore(item.nextElementSibling, item); syncOrder(); });
    item.querySelector('[data-delete-faq]').addEventListener('click', () => {
      const deletion = item.querySelector('[name$="-DELETE"]');
      if (deletion) deletion.checked = true;
      item.hidden = true;
    });
  };
  list.querySelectorAll('[data-faq-item]').forEach(bind);
  editor.querySelector('[data-add-faq]').addEventListener('click', () => {
    const index = Number(total.value);
    const wrapper = document.createElement('div');
    wrapper.innerHTML = editor.querySelector('[data-empty-faq]').innerHTML.replaceAll('__prefix__', index);
    const item = wrapper.firstElementChild;
    list.append(item);
    total.value = index + 1;
    bind(item);
    syncOrder();
    item.querySelector('input:not([type="hidden"])').focus();
  });
  syncOrder();
});

document.querySelectorAll('[data-checkout-files]').forEach((list) => {
  const status = list.nextElementSibling;
  list.querySelectorAll('.checkout-file-remove').forEach((button) => {
    button.addEventListener('click', async () => {
      const row = button.closest('[data-checkout-file]');
      const filename = row.querySelector('strong').textContent;
      if (!window.confirm(`Remove ${filename} from this project?`)) return;
      button.disabled = true;
      try {
        await postJSON(`/api/files/${row.dataset.fileId}/remove/`);
        row.remove();
        if (!list.querySelector('[data-checkout-file]')) {
          const empty = document.createElement('p');
          empty.className = 'muted';
          empty.dataset.checkoutFilesEmpty = '';
          empty.textContent = 'No files have been uploaded for this project yet.';
          list.append(empty);
        }
        announce(status, `${filename} removed from this project.`);
      } catch (error) {
        announce(status, error.message, true);
        button.disabled = false;
      }
    });
  });
});
async function getJSON(url) {
  const response = await fetch(url, {credentials: 'same-origin'});
  const body = await response.json().catch(() => ({error: 'The request could not be completed. Please try again.'}));
  if (!response.ok) throw new Error(body.error || 'Request failed.');
  return body;
}
function announce(status, message, isError = false) {
  status.setAttribute('role', isError ? 'alert' : 'status');
  status.setAttribute('aria-live', isError ? 'assertive' : 'polite');
  status.style.color = isError ? '#a1352d' : '';
  status.textContent = message;
}
async function uploadOriginal(permission, file, progress, attempts = 2) {
  let lastError;
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    try {
      await new Promise((resolve, reject) => {
        const xhr = new XMLHttpRequest();
        xhr.open(permission.method, permission.url);
        Object.entries(permission.headers).forEach(([key, value]) => xhr.setRequestHeader(key, value));
        xhr.upload.onprogress = event => {if (event.lengthComputable) progress.value = Math.round(event.loaded / event.total * 100);};
        xhr.onload = () => xhr.status >= 200 && xhr.status < 300 ? resolve() : reject(new Error('Storage rejected the upload.'));
        xhr.onerror = () => reject(new Error('Upload connection interrupted.'));
        xhr.onabort = () => reject(new Error('Upload cancelled.'));
        xhr.send(file);
      });
      return;
    } catch (error) {
      lastError = error;
      if (attempt < attempts) await new Promise(resolve => window.setTimeout(resolve, 750));
    }
  }
  throw new Error(`${lastError.message} Please retry this file.`);
}
document.querySelectorAll('.upload-form').forEach(uploadForm => {
  const input = uploadForm.querySelector('.upload-files');
  const status = uploadForm.querySelector('.upload-status');
  const maxFiles = Number(uploadForm.dataset.maxFiles || 0);
  const existingFiles = Number(uploadForm.dataset.existingFiles || 0);
  const exceedsFileLimit = () => maxFiles && existingFiles + input.files.length > maxFiles;
  input.addEventListener('change', () => {
    if (exceedsFileLimit()) announce(status, `Maximum ${maxFiles} inspiration uploads.`, true);
    else if (status.getAttribute('role') === 'alert') announce(status, '');
  });
  uploadForm.addEventListener('submit', async event => {
    event.preventDefault();
    if (exceedsFileLimit()) {
      announce(status, `Maximum ${maxFiles} inspiration uploads.`, true);
      return;
    }
    const button = uploadForm.querySelector('button');
    const progress = uploadForm.querySelector('.upload-progress');
    const files = [...input.files];
    const category = uploadForm.dataset.fixedCategory || uploadForm.querySelector('[name="category"]').value;
    button.disabled = true;
    try {
      for (const file of files) {
        announce(status, `Checking original: ${file.name}`);
        // Incremental hashing keeps memory bounded for large video files.
        const sha256 = await window.hashOriginal(file);
        const result = await postJSON(`/api/projects/${uploadForm.dataset.projectId}/uploads/`, {filename: file.name, size_bytes: file.size, content_type: file.type || 'application/octet-stream', category, sha256});
        progress.hidden = false; progress.value = 0;
        announce(status, `Uploading ${file.name}…`);
        await uploadOriginal(result.upload, file, progress);
        announce(status, `Verifying ${file.name}…`);
        const completed = await postJSON(`/api/files/${result.file_id}/complete/`);
        if (completed.available_to_client) announce(status, `${file.name} saved as version ${completed.version} and shared with the client.`);
      }
      announce(status, category === 'draft' || category === 'final' ? 'Deliverables uploaded, verified, and shared with the client.' : 'Originals uploaded and verified.');
      window.location.reload();
    } catch (error) { announce(status, error.message, true); }
    finally { button.disabled = false; }
  });
});
document.querySelectorAll('.download-button').forEach(button => button.addEventListener('click', async () => {
  const status = document.getElementById('download-status');
  button.disabled = true;
  try {
    announce(status, 'Preparing private download…');
    const result = await postJSON(`/api/files/${button.dataset.fileId}/download/`);
    const link = document.createElement('a'); link.href = result.url; link.rel = 'noreferrer'; link.download = ''; document.body.appendChild(link); link.click(); link.remove();
    announce(status, 'Download started. Your original quality is preserved.');
  } catch (error) {announce(status, error.message, true);}
  finally {button.disabled = false;}
}));

const editorSearchForm = document.querySelector('[data-editor-search-form]');
if (editorSearchForm) {
  const editorSearch = editorSearchForm.querySelector('[data-editor-search]');
  const editorSort = editorSearchForm.querySelector('[data-editor-sort]');
  let editorSearchTimer;
  editorSearch.addEventListener('input', () => {
    window.clearTimeout(editorSearchTimer);
    editorSearchTimer = window.setTimeout(() => editorSearchForm.submit(), 250);
  });
  editorSearchForm.querySelectorAll('[data-editor-sort-choice]').forEach(choice => {
    choice.addEventListener('change', () => {
      editorSort.value = choice.value;
      editorSearchForm.submit();
    });
  });
}

const newOrderForm = document.querySelector('[data-new-order-form]');
if (newOrderForm) {
  const customFields = newOrderForm.querySelector('[data-custom-fields]');
  const standardUploadFields = newOrderForm.querySelector('[data-standard-upload-fields]');
  const briefFields = newOrderForm.querySelector('[data-brief-fields]');
  const submitRow = newOrderForm.querySelector('[data-submit-row]');
  const submitButton = submitRow.querySelector('[type="submit"]');
  const retryButton = submitRow.querySelector('.upload-retry-button');
  const submitStatus = submitRow.querySelector('.form-submit-status');
  const wordingDirection = newOrderForm.querySelector('[data-wording-direction]');
  const fontName = newOrderForm.querySelector('[data-font-name]');
  const fontInspiration = newOrderForm.querySelector('[data-font-inspiration]');
  const fontInspirationInput = newOrderForm.querySelector('.brief-font-inspiration-files');
  const fontInspirationStatus = newOrderForm.querySelector('.brief-font-inspiration-status');
  const wordingCheckbox = newOrderForm.querySelector('#id_wants_wording');
  const fontSelection = newOrderForm.querySelector('#id_wording_direction');
  const songChoice = newOrderForm.querySelector('#id_song_choice');
  const songDetails = newOrderForm.querySelector('[data-song-details]');
  const projectTitle = newOrderForm.querySelector('#id_title');
  const reelDuration = newOrderForm.querySelector('#id_reel_duration');
  const fontNameInput = newOrderForm.querySelector('#id_font_name');
  const pricingPeriodFields = [...newOrderForm.querySelectorAll('[name="pricing_period"]')];
  const lockedPricingPeriods = [...newOrderForm.querySelectorAll('[data-pricing-period-locked]')];
  const pricingPeriodUpcoming = newOrderForm.querySelector('#pricing-period-upcoming');
  let selectedOrderChoice = newOrderForm.querySelector('[name="order_choice"]:checked')?.value || null;
  let estimateRequest = 0;
  const updatePlanPricing = () => {
    newOrderForm.querySelectorAll('[data-plan-card]').forEach(card => {
      const price = card.dataset.pricePerReel || '';
      const available = card.dataset.planActive === 'true' && Boolean(price);
      const input = card.querySelector('[name="order_choice"]');
      card.classList.toggle('unavailable', !available);
      card.setAttribute('aria-disabled', String(!available));
      if (input) {
        input.disabled = !available;
        if (!available && input.checked) input.checked = false;
      }
      card.querySelector('[data-plan-price]').textContent = price || 'Coming soon';
      card.querySelector('[data-plan-period-label]').textContent = price ? '/reel' : '';
    });
  };
  lockedPricingPeriods.forEach(option => option.addEventListener('click', () => {
    pricingPeriodFields.forEach(field => { field.checked = field.value === 'per_reel'; });
    pricingPeriodUpcoming.hidden = false;
    announce(pricingPeriodUpcoming, 'Upcoming');
    updatePlanPricing();
  }));
  updatePlanPricing();
  const updateOrderFields = () => {
    const selectedChoice = newOrderForm.querySelector('[name="order_choice"]:checked')?.value || '';
    const custom = selectedChoice === 'custom';
    const standard = selectedChoice.startsWith('plan:');
    standardUploadFields.hidden = !standard;
    standardUploadFields.classList.toggle('is-hidden', !standard);
    standardUploadFields.querySelectorAll('input').forEach(field => field.disabled = !standard);
    customFields.hidden = !custom;
    customFields.classList.toggle('is-hidden', !custom);
    customFields.querySelectorAll('input, select').forEach(field => field.disabled = !custom);
    briefFields.hidden = !custom;
    briefFields.classList.toggle('is-hidden', !custom);
    briefFields.querySelectorAll('input, select, textarea').forEach(field => field.disabled = !custom);
    submitRow.hidden = !selectedChoice;
    submitRow.classList.toggle('is-hidden', !selectedChoice);
    submitButton.disabled = !selectedChoice;
    const wording = custom && wordingCheckbox.checked;
    projectTitle.required = custom;
    reelDuration.required = custom;
    wordingDirection.hidden = !wording;
    wordingDirection.querySelectorAll('select').forEach(field => field.disabled = !wording);
    fontSelection.required = wording;
    const ownFont = wording && fontSelection.value === 'own_font';
    fontName.hidden = !ownFont;
    fontName.querySelectorAll('input').forEach(field => field.disabled = !ownFont);
    fontNameInput.required = ownFont;
    const uploadsFontInspiration = wording && fontSelection.value === 'font_inspiration';
    fontInspiration.hidden = !uploadsFontInspiration;
    fontInspirationInput.disabled = !uploadsFontInspiration;
    if (custom && !uploadsFontInspiration) {
      fontInspirationInput.value = '';
      announce(fontInspirationStatus, '');
    }
    const providesSong = ['provide', 'both'].includes(songChoice.value);
    songDetails.hidden = !providesSong;
    songDetails.querySelectorAll('textarea, input').forEach(field => field.disabled = !providesSong);
    if (custom) updateCustomEstimate();
  };
  const updateCustomEstimate = async () => {
    const requestNumber = ++estimateRequest;
    const duration = newOrderForm.querySelector('#id_reel_duration').value;
    if (!duration) return;
    try {
      await postJSON('/api/quote/', {
        colour_grading: newOrderForm.querySelector('#id_colour_grading').checked,
        quality_enhancement: newOrderForm.querySelector('#id_quality_enhancement').checked,
        reel_duration: duration,
        wants_wording: wordingCheckbox.checked,
        wording_direction: wordingCheckbox.checked ? newOrderForm.querySelector('#id_wording_direction').value : '',
        song_choice: songChoice.value,
        overlays: newOrderForm.querySelector('#id_overlays').checked,
        beat_sync: newOrderForm.querySelector('#id_beat_sync').checked,
        revisions_needed: newOrderForm.querySelector('#id_revisions_needed').value,
      });
      if (requestNumber !== estimateRequest) return;
    } catch (_error) {
      // Save and Proceed remains authoritative and reports any quotation error.
    }
  };
  newOrderForm.addEventListener('click', event => {
    const choice = event.target.closest('[name="order_choice"]');
    if (!choice || choice.disabled) return;
    if (selectedOrderChoice === choice.value) {
      window.setTimeout(() => {
        choice.checked = false;
        selectedOrderChoice = null;
        updateOrderFields();
      }, 0);
      return;
    }
    selectedOrderChoice = choice.value;
  });
  newOrderForm.addEventListener('change', event => {
    if (event.target.name === 'pricing_period') updatePlanPricing();
    if (event.target.name === 'order_choice') {
      selectedOrderChoice = event.target.checked ? event.target.value : null;
    }
    updateOrderFields();
  });
  updateOrderFields();
  const inspirationBox = newOrderForm.querySelector('.inspiration-upload-box');
  const clipInput = newOrderForm.querySelector('.brief-upload-files');
  const clipStatus = newOrderForm.querySelector('.brief-upload-status');
  const inspirationInput = newOrderForm.querySelector('.brief-inspiration-files');
  const inspirationStatus = newOrderForm.querySelector('.brief-inspiration-status');
  const standardInspirationBox = newOrderForm.querySelector('.standard-inspiration-upload-box');
  const standardClipInput = newOrderForm.querySelector('.standard-brief-upload-files');
  const standardClipStatus = newOrderForm.querySelector('.standard-brief-upload-status');
  const standardInspirationInput = newOrderForm.querySelector('.standard-brief-inspiration-files');
  const standardInspirationStatus = newOrderForm.querySelector('.standard-brief-inspiration-status');
  let existingInspirationFiles = Number(inspirationBox.dataset.existingFiles || 0);
  const inspirationUploadLimit = 3;
  const uploadsEnabled = newOrderForm.dataset.uploadEnabled === 'true';
  const fileKey = file => `${file.name}:${file.size}:${file.lastModified}:${file.type}`;
  const syncFileInput = (input, files) => {
    try {
      const acceptedFiles = new DataTransfer();
      files.forEach(file => acceptedFiles.items.add(file));
      input.files = acceptedFiles.files;
    } catch (_error) {
      // Submission uses the internal queue when FileList replacement is unavailable.
      input.value = '';
    }
  };
  let selectedClipFiles = [];
  let selectedInspirationFiles = [];
  let selectedStandardClipFiles = [];
  let selectedStandardInspirationFiles = [];
  clipInput.addEventListener('change', () => {
    const knownFiles = new Set(selectedClipFiles.map(fileKey));
    for (const file of clipInput.files) {
      const key = fileKey(file);
      if (!knownFiles.has(key)) {
        selectedClipFiles.push(file);
        knownFiles.add(key);
      }
    }
    syncFileInput(clipInput, selectedClipFiles);
    if (!uploadsEnabled && selectedClipFiles.length) {
      announce(clipStatus, 'File uploads are temporarily unavailable. Your project has not been saved.', true);
    } else if (selectedClipFiles.length) {
      announce(clipStatus, `${selectedClipFiles.length} clip${selectedClipFiles.length === 1 ? '' : 's'} selected.`);
    }
  });
  inspirationInput.addEventListener('change', () => {
    const incomingFiles = [...inspirationInput.files];
    let remainingSlots = Math.max(
      0,
      inspirationUploadLimit - existingInspirationFiles - selectedInspirationFiles.length,
    );
    let rejected = false;
    for (const file of incomingFiles) {
      if (remainingSlots === 0) {
        rejected = true;
        continue;
      }
      selectedInspirationFiles.push(file);
      remainingSlots -= 1;
    }
    syncFileInput(inspirationInput, selectedInspirationFiles);
    if (!uploadsEnabled && selectedInspirationFiles.length) {
      announce(inspirationStatus, 'File uploads are temporarily unavailable. Your project has not been saved.', true);
    } else if (rejected) {
      announce(inspirationStatus, 'Max uploads: 3.', true);
    } else if (selectedInspirationFiles.length) {
      announce(
        inspirationStatus,
        `${selectedInspirationFiles.length} inspiration file${selectedInspirationFiles.length === 1 ? '' : 's'} selected.`,
      );
    } else if (inspirationStatus.getAttribute('role') === 'alert') {
      announce(inspirationStatus, '');
    }
  });
  standardClipInput.addEventListener('change', () => {
    const knownFiles = new Set(selectedStandardClipFiles.map(fileKey));
    for (const file of standardClipInput.files) {
      const key = fileKey(file);
      if (!knownFiles.has(key)) {
        selectedStandardClipFiles.push(file);
        knownFiles.add(key);
      }
    }
    syncFileInput(standardClipInput, selectedStandardClipFiles);
    if (!uploadsEnabled && selectedStandardClipFiles.length) {
      announce(standardClipStatus, 'File uploads are temporarily unavailable. Your project has not been saved.', true);
    } else if (selectedStandardClipFiles.length) {
      announce(standardClipStatus, `${selectedStandardClipFiles.length} clip${selectedStandardClipFiles.length === 1 ? '' : 's'} selected.`);
    }
  });
  standardInspirationInput.addEventListener('change', () => {
    const incomingFiles = [...standardInspirationInput.files];
    let remainingSlots = Math.max(
      0,
      inspirationUploadLimit - Number(standardInspirationBox.dataset.existingFiles || 0) - selectedStandardInspirationFiles.length,
    );
    let rejected = false;
    for (const file of incomingFiles) {
      if (remainingSlots === 0) {
        rejected = true;
        continue;
      }
      selectedStandardInspirationFiles.push(file);
      remainingSlots -= 1;
    }
    syncFileInput(standardInspirationInput, selectedStandardInspirationFiles);
    if (!uploadsEnabled && selectedStandardInspirationFiles.length) {
      announce(standardInspirationStatus, 'File uploads are temporarily unavailable. Your project has not been saved.', true);
    } else if (rejected) {
      announce(standardInspirationStatus, 'Max uploads: 3.', true);
    } else if (selectedStandardInspirationFiles.length) {
      announce(
        standardInspirationStatus,
        `${selectedStandardInspirationFiles.length} inspiration file${selectedStandardInspirationFiles.length === 1 ? '' : 's'} selected.`,
      );
    } else if (standardInspirationStatus.getAttribute('role') === 'alert') {
      announce(standardInspirationStatus, '');
    }
  });
  const fontImageExtensions = ['.avif', '.bmp', '.gif', '.heic', '.heif', '.jpeg', '.jpg', '.png', '.tif', '.tiff', '.webp'];
  const fontInspirationError = () => {
    const file = fontInspirationInput.files[0];
    if (!file) return '';
    const extension = file.name.includes('.') ? `.${file.name.split('.').pop().toLowerCase()}` : '';
    if (['.doc', '.docx', '.pdf'].includes(extension)) return 'Word documents and PDFs are not allowed.';
    if (!file.type.startsWith('image/') || !fontImageExtensions.includes(extension)) return 'Upload a picture file.';
    if (file.size >= 1024 * 1024) return 'The picture must be less than 1 MB.';
    return '';
  };
  fontInspirationInput.addEventListener('change', () => {
    const error = fontInspirationError();
    if (error) announce(fontInspirationStatus, error, true);
    else if (fontInspirationStatus.getAttribute('role') === 'alert') announce(fontInspirationStatus, '');
  });
  newOrderForm.querySelectorAll('.brief-file-remove').forEach(button => {
    button.addEventListener('click', async () => {
      const row = button.closest('[data-brief-file]');
      const removalStatus = newOrderForm.querySelector('.brief-file-remove-status');
      button.disabled = true;
      try {
        await postJSON(`/api/files/${row.dataset.fileId}/remove/`);
        if (row.dataset.fileCategory === 'reference') {
          existingInspirationFiles = Math.max(0, existingInspirationFiles - 1);
          inspirationBox.dataset.existingFiles = String(existingInspirationFiles);
        }
        const filename = row.querySelector('strong').textContent;
        row.remove();
        announce(removalStatus, `${filename} removed from this brief.`);
      } catch (error) {
        announce(removalStatus, error.message, true);
        button.disabled = false;
      }
    });
  });
  retryButton.addEventListener('click', () => {
    retryButton.hidden = true;
    newOrderForm.requestSubmit(submitButton);
  });
  const clearFieldError = field => {
    const errorId = `${field.id || field.name}-client-error`;
    const describedBy = (field.getAttribute('aria-describedby') || '')
      .split(/\s+/)
      .filter(id => id && id !== errorId);
    field.removeAttribute('aria-invalid');
    if (describedBy.length) field.setAttribute('aria-describedby', describedBy.join(' '));
    else field.removeAttribute('aria-describedby');
    document.getElementById(errorId)?.remove();
  };
  const showFieldError = (field, message = 'This field is required.') => {
    if (!field) return;
    clearFieldError(field);
    field.setAttribute('aria-invalid', 'true');
    const error = document.createElement('p');
    error.className = 'field-validation-error';
    error.id = `${field.id || field.name}-client-error`;
    error.setAttribute('role', 'alert');
    error.textContent = message;
    field.setAttribute('aria-describedby', [field.getAttribute('aria-describedby'), error.id].filter(Boolean).join(' '));
    field.insertAdjacentElement('afterend', error);
  };
  const focusFirstInvalid = () => {
    const firstInvalid = newOrderForm.querySelector('[aria-invalid="true"], :invalid');
    firstInvalid?.scrollIntoView({behavior: 'smooth', block: 'center'});
    firstInvalid?.focus({preventScroll: true});
  };
  const showServerErrors = errors => {
    let firstField = null;
    Object.entries(errors).forEach(([name, messages]) => {
      if (name === '__all__') {
        announce(submitStatus, messages.join(' '), true);
        return;
      }
      const field = newOrderForm.elements.namedItem(name);
      const target = field instanceof RadioNodeList ? field[0] : field;
      if (!target) return;
      showFieldError(target, messages.join(' '));
      firstField ||= target;
    });
    if (firstField) window.setTimeout(focusFirstInvalid, 0);
  };
  newOrderForm.addEventListener('invalid', event => {
    const message = event.target.validity.valueMissing
      ? 'This field is required.'
      : event.target.validationMessage || 'Review this field.';
    showFieldError(event.target, message);
    window.setTimeout(focusFirstInvalid, 0);
  }, true);
  newOrderForm.querySelectorAll('input, select, textarea').forEach(field => {
    ['input', 'change'].forEach(type => field.addEventListener(type, () => clearFieldError(field)));
  });
  submitButton.addEventListener('click', () => {
    const invalidField = newOrderForm.querySelector(':invalid');
    if (!invalidField) return;
    const label = invalidField.labels?.[0]?.textContent?.trim() || 'the highlighted required field';
    announce(submitStatus, `Complete ${label} before saving.`, true);
  });
  newOrderForm.addEventListener('submit', async event => {
    retryButton.hidden = true;
    const submittingStandardPlan = newOrderForm.querySelector('[name="order_choice"]:checked')?.value.startsWith('plan:');
    const activeClipInput = submittingStandardPlan ? standardClipInput : clipInput;
    const activeInspirationInput = submittingStandardPlan ? standardInspirationInput : inspirationInput;
    const activeClipStatus = submittingStandardPlan ? standardClipStatus : clipStatus;
    const activeInspirationStatus = submittingStandardPlan ? standardInspirationStatus : inspirationStatus;
    const clipFiles = [...(submittingStandardPlan
      ? (selectedStandardClipFiles.length ? selectedStandardClipFiles : standardClipInput.files)
      : (selectedClipFiles.length ? selectedClipFiles : clipInput.files))];
    const inspirationFiles = [...(submittingStandardPlan
      ? (selectedStandardInspirationFiles.length ? selectedStandardInspirationFiles : standardInspirationInput.files)
      : (selectedInspirationFiles.length ? selectedInspirationFiles : inspirationInput.files))];
    const fontInspirationFiles = fontInspirationInput.disabled ? [] : [...fontInspirationInput.files];
    const hasUploads = clipFiles.length || inspirationFiles.length || fontInspirationFiles.length;
    if (hasUploads && !uploadsEnabled) {
      event.preventDefault();
      const activeStatus = clipFiles.length ? activeClipStatus : inspirationFiles.length ? activeInspirationStatus : fontInspirationStatus;
      announce(activeStatus, 'File uploads are temporarily unavailable. Your project has not been saved.', true);
      announce(submitStatus, 'Remove the selected files or try again when uploads are available.', true);
      return;
    }
    const fontError = fontInspirationError();
    if (fontError) {
      event.preventDefault();
      announce(fontInspirationStatus, fontError, true);
      announce(submitStatus, 'Correct the font inspiration file before saving.', true);
      return;
    }
    announce(submitStatus, 'Saving your creative brief…');
    submitButton.disabled = true;
    if (!hasUploads) return;
    event.preventDefault();
    const button = submitButton;
    const clipProgress = newOrderForm.querySelector('.brief-upload-progress');
    const inspirationProgress = newOrderForm.querySelector('.brief-inspiration-progress');
    const fontInspirationProgress = newOrderForm.querySelector('.brief-font-inspiration-progress');
    button.disabled = true;
    try {
      const activeStatus = clipFiles.length ? activeClipStatus : inspirationFiles.length ? activeInspirationStatus : fontInspirationStatus;
      announce(activeStatus, 'Saving your creative brief…');
      const formData = new FormData(newOrderForm);
      formData.delete('clips');
      formData.delete('inspiration_files');
      formData.delete('font_inspiration');
      formData.delete('standard_clips');
      formData.delete('standard_inspiration_files');
      const response = await fetch(newOrderForm.action || window.location.href, {
        method: 'POST', credentials: 'same-origin',
        headers: {'X-CSRFToken': csrf(), 'X-Requested-With': 'XMLHttpRequest'}, body: formData,
      });
      if (response.status === 422) {
        const result = await response.json();
        showServerErrors(result.errors || {});
        announce(submitStatus, 'Review the highlighted field and try again.', true);
        button.disabled = false;
        return;
      }
      if (!response.ok) throw new Error('The creative brief could not be saved. Please try again.');
      if (!response.redirected) {
        document.open(); document.write(await response.text()); document.close();
        return;
      }
      const savedPath = new URL(response.url).pathname;
      const projectMatch = savedPath.match(
        /^\/(?:client\/(?:projects|checkout)|orders)\/([0-9a-f-]+)(?:\/edit)?\/$/i,
      );
      if (!projectMatch) throw new Error('The saved project could not be identified. Please upload your files from the project page.');
      const projectId = projectMatch[1];
      newOrderForm.action = `/client/projects/${projectId}/edit/`;
      window.history.replaceState({}, '', newOrderForm.action);
      const uploadedFileIds = [];
      const uploadFiles = async (files, category, progress, status, onUploaded) => {
        for (const file of files) {
          announce(status, `Checking original: ${file.name}`);
          const sha256 = await window.hashOriginal(file);
          const result = await postJSON(`/api/projects/${projectId}/uploads/`, {
            filename: file.name, size_bytes: file.size,
            content_type: file.type || 'application/octet-stream', category, sha256,
          });
          progress.hidden = false; progress.value = 0;
          announce(status, `Uploading ${file.name}…`);
          try {
            await uploadOriginal(result.upload, file, progress);
            announce(status, `Verifying ${file.name}…`);
            let verificationError;
            for (let attempt = 1; attempt <= 2; attempt += 1) {
              try {
                await postJSON(`/api/files/${result.file_id}/complete/`);
                verificationError = null;
                break;
              } catch (error) {
                verificationError = error;
                if (attempt < 2) await new Promise(resolve => window.setTimeout(resolve, 750));
              }
            }
            if (verificationError) throw verificationError;
          } catch (error) {
            await postJSON(`/api/files/${result.file_id}/remove/`).catch(() => {});
            throw error;
          }
          uploadedFileIds.push(result.file_id);
          onUploaded(file);
        }
      };
      const activeClipProgress = submittingStandardPlan
        ? newOrderForm.querySelector('.standard-brief-upload-progress')
        : clipProgress;
      const activeInspirationProgress = submittingStandardPlan
        ? newOrderForm.querySelector('.standard-brief-inspiration-progress')
        : inspirationProgress;
      await uploadFiles(clipFiles, 'source', activeClipProgress, activeClipStatus, file => {
        if (submittingStandardPlan) selectedStandardClipFiles = selectedStandardClipFiles.filter(item => item !== file);
        else selectedClipFiles = selectedClipFiles.filter(item => item !== file);
        syncFileInput(activeClipInput, submittingStandardPlan ? selectedStandardClipFiles : selectedClipFiles);
      });
      await uploadFiles(inspirationFiles, 'reference', activeInspirationProgress, activeInspirationStatus, file => {
        if (submittingStandardPlan) selectedStandardInspirationFiles = selectedStandardInspirationFiles.filter(item => item !== file);
        else selectedInspirationFiles = selectedInspirationFiles.filter(item => item !== file);
        syncFileInput(activeInspirationInput, submittingStandardPlan ? selectedStandardInspirationFiles : selectedInspirationFiles);
      });
      await uploadFiles(fontInspirationFiles, 'font_reference', fontInspirationProgress, fontInspirationStatus, () => {
        fontInspirationInput.value = '';
      });
      const storedProject = await getJSON(`/api/projects/${projectId}/`);
      const storedFileIds = new Set(storedProject.files.map(file => file.id));
      if (uploadedFileIds.some(fileId => !storedFileIds.has(fileId))) {
        throw new Error('A file could not be confirmed in Project Files. Please retry before leaving this page.');
      }
      window.location.assign(response.url);
    } catch (error) {
      const activeStatus = clipFiles.length ? activeClipStatus : inspirationFiles.length ? activeInspirationStatus : fontInspirationStatus;
      announce(activeStatus, error.message, true);
      announce(submitStatus, error.message, true);
      retryButton.hidden = false;
      button.disabled = false;
    }
  });
  updateOrderFields();
  const serverInvalidField = newOrderForm.querySelector('[aria-invalid="true"]');
  if (serverInvalidField) {
    serverInvalidField.scrollIntoView({behavior: 'smooth', block: 'center'});
    serverInvalidField.focus({preventScroll: true});
  }
}

document.querySelectorAll('[data-project-filter]').forEach(panel => {
  const select = panel.querySelector('[data-project-status-filter]');
  const rows = [...panel.querySelectorAll('[data-project-row]')];
  const empty = panel.querySelector('[data-project-filter-empty]');
  const summary = panel.querySelector('[data-project-filter-summary]');
  if (!select || !empty || !summary) return;
  const applyProjectFilter = () => {
    const selected = select.value;
    let visibleCount = 0;
    rows.forEach(row => {
      const matches = selected === 'all' || row.dataset.statusGroup === selected;
      row.hidden = !matches;
      if (matches) visibleCount += 1;
    });
    empty.hidden = visibleCount !== 0 || rows.length === 0;
    const label = select.options[select.selectedIndex].text;
    summary.textContent = `${visibleCount} ${label === 'All' ? '' : `${label.toLowerCase()} `}project${visibleCount === 1 ? '' : 's'}`;
  };
  select.addEventListener('change', applyProjectFilter);
  applyProjectFilter();
});

const pricingCurrency = document.querySelector('#id_currency');
const majorUnitInputs = [...document.querySelectorAll('[data-money-input]')];
if (pricingCurrency && majorUnitInputs.length) {
  const currencySpecs = {
    INR: {symbol: '₹', exponent: 2},
    USD: {symbol: '$', exponent: 2},
    EUR: {symbol: '€', exponent: 2},
    GBP: {symbol: '£', exponent: 2},
    JPY: {symbol: '¥', exponent: 0},
    KRW: {symbol: '₩', exponent: 0},
  };
  const updateMoneyInputs = () => {
    const spec = currencySpecs[pricingCurrency.value] || {symbol: '', exponent: 2};
    majorUnitInputs.forEach(input => {
      const symbol = input.closest('.money-input-shell')?.querySelector('[data-currency-symbol]');
      if (symbol) symbol.textContent = spec.symbol;
      input.step = spec.exponent === 0 ? '1' : '0.01';
      input.inputMode = spec.exponent === 0 ? 'numeric' : 'decimal';
      const label = document.querySelector(`label[for="${CSS.escape(input.id)}"]`);
      if (label) label.textContent = `${input.dataset.baseLabel}${spec.symbol ? ` (${spec.symbol})` : ''}`;
    });
  };
  pricingCurrency.addEventListener('change', updateMoneyInputs);
  updateMoneyInputs();
}

const notificationMenu = document.querySelector('[data-notification-menu]');
if (notificationMenu) {
  const toggle = notificationMenu.querySelector('[data-notification-toggle]');
  const dropdown = notificationMenu.querySelector('[data-notification-dropdown]');
  const close = () => { dropdown.hidden = true; toggle.setAttribute('aria-expanded', 'false'); };
  toggle.addEventListener('click', event => {
    event.stopPropagation();
    dropdown.hidden = !dropdown.hidden;
    toggle.setAttribute('aria-expanded', String(!dropdown.hidden));
  });
  document.addEventListener('click', event => { if (!notificationMenu.contains(event.target)) close(); });
  document.addEventListener('keydown', event => { if (event.key === 'Escape') { close(); toggle.focus(); } });
}

const revisionPlanGroup = document.querySelector('[data-revision-plans]');
if (revisionPlanGroup) {
  const cards = [...revisionPlanGroup.querySelectorAll('[data-revision-plan]')];
  const status = document.querySelector('[data-revision-selection-status]');
  const panel = document.querySelector('[data-revision-request-panel]');
  const form = panel?.querySelector('[data-revision-order-form]');
  const planInput = form?.querySelector('[data-revision-plan-input]');
  const fileWrap = form?.querySelector('[data-revision-files]');
  const fileInput = form?.querySelector('#revision-files');
  const syncForm = card => {
    const selected = Boolean(card);
    if (panel) panel.hidden = !selected;
    if (planInput) planInput.value = selected ? card.dataset.revisionPlanId : '';
    const supportsFiles = selected && card.dataset.revisionPlanSlot === '3';
    if (fileWrap) fileWrap.hidden = !supportsFiles;
    if (fileInput) {
      fileInput.disabled = !supportsFiles;
      if (!supportsFiles) fileInput.value = '';
    }
  };
  cards.forEach(card => {
    card.addEventListener('click', () => {
      const willSelect = card.getAttribute('aria-pressed') !== 'true';
      cards.forEach(candidate => {
        candidate.setAttribute('aria-pressed', 'false');
        candidate.querySelector('[data-revision-plan-state]').textContent = 'Select plan';
      });
      if (willSelect) {
        card.setAttribute('aria-pressed', 'true');
        card.querySelector('[data-revision-plan-state]').textContent = 'Selected';
        status.textContent = `${card.dataset.revisionPlanName} selected.`;
        syncForm(card);
      } else {
        status.textContent = 'No revision plan selected.';
        syncForm(null);
        form?.reset();
      }
    });
  });
  if (form) form.addEventListener('submit', async event => {
    event.preventDefault();
    const button = form.querySelector('[type="submit"]');
    const submitStatus = form.querySelector('.form-submit-status');
    const progress = form.querySelector('.revision-upload-progress');
    const uploadStatus = form.querySelector('.revision-upload-status');
    const projectInput = form.elements.namedItem('project_id');
    const songInput = form.elements.namedItem('song_reference');
    const changesInput = form.elements.namedItem('changes');
    button.disabled = true;
    try {
      const fileIds = [];
      for (const file of [...(fileInput?.files || [])]) {
        if (form.dataset.uploadEnabled !== 'true') throw new Error('File uploads are not configured yet.');
        announce(uploadStatus, `Checking original: ${file.name}`);
        const sha256 = await window.hashOriginal(file);
        const reserved = await postJSON(`/api/projects/${projectInput.value}/uploads/`, {
          filename: file.name, size_bytes: file.size,
          content_type: file.type || 'application/octet-stream', category: 'asset', sha256,
        });
        progress.hidden = false; progress.value = 0;
        announce(uploadStatus, `Uploading ${file.name}…`);
        await uploadOriginal(reserved.upload, file, progress);
        await postJSON(`/api/files/${reserved.file_id}/complete/`);
        fileIds.push(reserved.file_id);
      }
      announce(submitStatus, 'Saving revision checkout…');
      const result = await postJSON(form.dataset.createUrl, {
        plan_id: planInput.value,
        project_id: projectInput.value,
        song_reference: songInput.value,
        changes: changesInput.value,
        request_key: crypto.randomUUID(),
        file_ids: fileIds,
      });
      window.location.assign(result.redirect);
    } catch (error) {
      announce(submitStatus, error.message, true);
      button.disabled = false;
    }
  });
}

const notificationForm = document.querySelector('[data-notification-form]');
if (notificationForm) {
  const audience = notificationForm.querySelector('#id_audience');
  const target = notificationForm.querySelector('[data-target-user-field]');
  const upload = notificationForm.querySelector('#id_poster_upload');
  const preview = notificationForm.querySelector('[data-poster-preview]');
  const syncTarget = () => { target.hidden = audience.value !== 'user'; };
  audience.addEventListener('change', syncTarget); syncTarget();
  upload.addEventListener('change', () => {
    if (preview.src.startsWith('blob:')) URL.revokeObjectURL(preview.src);
    const file = upload.files[0];
    preview.hidden = !file;
    if (file) preview.src = URL.createObjectURL(file);
  });
}

const landingPage = document.body.classList.contains('landing-page');
if (landingPage) {
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const mobileLanding = window.matchMedia('(max-width: 760px)');
  const landingPanels = [...document.querySelectorAll('main > .hero, main > .section')];
  const heroArt = document.querySelector('.hero-art');
  let mobileParallaxFrame = 0;

  const updateMobileParallax = () => {
    mobileParallaxFrame = 0;
    if (!mobileLanding.matches || reducedMotion.matches) {
      landingPanels.forEach(panel => {
        panel.style.removeProperty('--mobile-parallax-y');
        panel.style.removeProperty('--mobile-parallax-scale');
        if (mobileLanding.matches) {
          panel.style.setProperty('--sheet-top', `${Math.min(12, (window.innerHeight || document.documentElement.clientHeight) - panel.offsetHeight - 12)}px`);
        } else {
          panel.style.removeProperty('--sheet-top');
        }
      });
      heroArt?.style.removeProperty('--mobile-parallax-art-y');
      return;
    }

    const viewportHeight = window.innerHeight || document.documentElement.clientHeight;
    landingPanels.forEach(panel => {
      const rect = panel.getBoundingClientRect();
      const distance = (rect.top + rect.height / 2 - viewportHeight / 2) / viewportHeight;
      const progress = Math.max(-1, Math.min(1, distance));
      panel.style.setProperty('--mobile-parallax-y', `${(-progress * 12).toFixed(2)}px`);
      panel.style.setProperty('--mobile-parallax-scale', (1 - Math.abs(progress) * 0.008).toFixed(4));
      // Tall sheets pin by their bottom edge so all of their content scrolls past before the next sheet overlaps.
      panel.style.setProperty('--sheet-top', `${Math.min(12, viewportHeight - panel.offsetHeight - 12)}px`);
    });

    if (heroArt) {
      const rect = heroArt.getBoundingClientRect();
      const progress = Math.max(-1, Math.min(1, (rect.top - viewportHeight / 2) / viewportHeight));
      heroArt.style.setProperty('--mobile-parallax-art-y', `${(-progress * 10).toFixed(2)}px`);
    }
  };

  const queueMobileParallax = () => {
    if (mobileParallaxFrame) return;
    mobileParallaxFrame = window.requestAnimationFrame(updateMobileParallax);
  };

  window.addEventListener('scroll', queueMobileParallax, {passive: true});
  window.addEventListener('resize', queueMobileParallax, {passive: true});
  mobileLanding.addEventListener?.('change', queueMobileParallax);
  reducedMotion.addEventListener?.('change', queueMobileParallax);
  queueMobileParallax();

  const scrollToLandingSection = (hash, behavior = 'smooth') => {
    if (!hash || hash === '#') {
      window.scrollTo({top: 0, behavior});
      return;
    }
    const target = document.querySelector(hash);
    if (!target) return;
    const header = document.querySelector('.public-header');
    // A pinned panel's visible position depends on where we are scrolling from.
    const previousStyle = target.getAttribute('style');
    target.style.position = 'relative';
    target.style.inset = 'auto';
    target.style.transform = 'none';
    const top = target.getBoundingClientRect().top + window.scrollY - (header?.offsetHeight || 0) - 24;
    if (previousStyle === null) target.removeAttribute('style');
    else target.setAttribute('style', previousStyle);
    window.scrollTo({top: Math.max(0, top), behavior});
  };

  document.querySelectorAll('.public-header a[href^="/#"]').forEach(link => {
    link.addEventListener('click', event => {
      const destination = new URL(link.href, window.location.href);
      if (destination.pathname !== window.location.pathname) return;
      event.preventDefault();
      if (window.location.hash !== destination.hash) history.pushState(null, '', destination.hash);
      scrollToLandingSection(destination.hash, reducedMotion.matches ? 'auto' : 'smooth');
    });
  });

  window.addEventListener('popstate', () => {
    scrollToLandingSection(window.location.hash, reducedMotion.matches ? 'auto' : 'smooth');
  });
}

const deadlineNodes = [...document.querySelectorAll('[data-deadline]')];
if (deadlineNodes.length) {
  const renderDeadlines = () => {
    deadlineNodes.forEach(node => {
      const left = node.querySelector('[data-deadline-left]');
      const seconds = Math.floor((new Date(node.dataset.deadline) - Date.now()) / 1000);
      if (!left || Number.isNaN(seconds)) return;
      if (seconds <= 0) { left.textContent = 'Time is up'; return; }
      const minutes = Math.floor(seconds / 60);
      left.textContent = `${Math.floor(minutes / 60)}h ${String(minutes % 60).padStart(2, '0')}m left`;
    });
  };
  renderDeadlines();
  window.setInterval(renderDeadlines, 30000);
}
