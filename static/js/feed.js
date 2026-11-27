async function readResponse(response) {
  if (!response.ok) throw new Error('Request failed');
  const data = await response.json();
  if (!data.ok) throw new Error('Action failed');
  return data;
}

function announce(element, message) {
  const status = element.closest('.post-card, .sidebar-card').querySelector('.action-status');
  status.textContent = message;
}

async function updateButton(button, action) {
  button.disabled = true;
  announce(button, '');
  try {
    await action();
  } catch {
    announce(button, 'That didn’t work. Please try again.');
  } finally {
    button.disabled = false;
  }
}

async function openDiscussion(link, { focus = true } = {}) {
  const section = link.closest('.post-card').querySelector('.comments-section');
  const results = section.querySelector('.comment-results');
  section.hidden = false;
  link.setAttribute('aria-expanded', 'true');
  if (focus) section.querySelector('input[name="text"]').focus();
  if (results.dataset.loaded || results.getAttribute('aria-busy') === 'true') return;

  results.setAttribute('aria-busy', 'true');
  results.textContent = 'Loading comments…';
  try {
    const response = await fetch(results.dataset.url);
    if (!response.ok) throw new Error('Comments could not be loaded');
    results.innerHTML = await response.text();
    results.dataset.loaded = 'true';
  } catch {
    const fallback = document.createElement('a');
    fallback.href = link.href;
    fallback.textContent = 'Open the discussion to see the comments.';
    results.replaceChildren(fallback);
  } finally {
    results.removeAttribute('aria-busy');
  }
}

async function votePoll(button) {
  const block = button.closest('.poll-block');
  const options = [...block.querySelectorAll('button')];
  options.forEach(option => { option.disabled = true; });
  announce(button, '');
  try {
    const vote = Number(button.dataset.option);
    const data = await readResponse(await fetch(button.dataset.pollUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ option: vote }),
    }));
    options.forEach((option, index) => {
      const percentage = data.percentages[index] ?? 0;
      option.querySelector('.poll-bar-fill').style.width = percentage + '%';
      option.querySelector('.poll-pct').textContent = percentage + '%';
      option.classList.add('voted');
    });
    button.classList.add('poll-winner');
    block.querySelector('.poll-total').textContent = data.total + ' votes';
  } catch {
    announce(button, 'Your vote didn’t go through. Please try again.');
    options.forEach(option => { option.disabled = false; });
  }
}

document.addEventListener('click', async event => {
  const control = event.target.closest('button, a[data-open-discussion]');
  if (!control) return;

  if (control.matches('[data-open-discussion]')) {
    if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    const section = control.closest('.post-card').querySelector('.comments-section');
    if (section.hidden) {
      await openDiscussion(control);
    } else {
      section.hidden = true;
      control.setAttribute('aria-expanded', 'false');
    }
  } else if (control.dataset.likeUrl) {
    await updateButton(control, async () => {
      const data = await readResponse(await fetch(control.dataset.likeUrl, { method: 'POST' }));
      control.querySelector('.like-icon').textContent = data.liked ? '♥' : '♡';
      control.querySelector('.like-count').textContent = data.count;
      control.classList.toggle('liked', data.liked);
      control.setAttribute('aria-label', `Like (${data.count})`);
      control.setAttribute('aria-pressed', String(data.liked));
    });
  } else if (control.dataset.followUrl) {
    await updateButton(control, async () => {
      const data = await readResponse(await fetch(control.dataset.followUrl, { method: 'POST' }));
      control.textContent = data.following ? 'Following' : 'Follow';
      control.classList.toggle('following', data.following);
      control.setAttribute('aria-pressed', String(data.following));
    });
  } else if (control.dataset.pollUrl) {
    await votePoll(control);
  } else if (control.dataset.shareUrl) {
    const url = new URL(control.dataset.shareUrl, location.href).href;
    try {
      await navigator.clipboard.writeText(url);
      announce(control, 'Link copied.');
    } catch {
      window.prompt('Copy this post link', url);
    }
  }
});

document.addEventListener('submit', async event => {
  const form = event.target.closest('.bookmark-form');
  if (!form) return;
  event.preventDefault();
  const button = form.querySelector('button');
  await updateButton(button, async () => {
    const data = await readResponse(await fetch(form.action, {
      method: 'POST',
      headers: { Accept: 'application/json' },
      body: new FormData(form),
    }));
    form.elements.saved.value = data.saved ? '0' : '1';
    button.querySelector('.bookmark-label').textContent = data.saved ? 'Saved' : 'Save';
    button.setAttribute('aria-pressed', String(data.saved));
    announce(button, data.saved ? 'Post saved.' : 'Removed from Saved.');
  });
});

document.querySelectorAll('[data-open-discussion]').forEach(link => {
  link.setAttribute('aria-expanded', 'false');
  link.setAttribute('aria-controls', link.closest('.post-card').querySelector('.comments-section').id);
});

const oldPostLink = location.hash.match(/^#post-(\d+)$/);
if (oldPostLink && location.pathname.endsWith('/feed')) {
  const post = document.getElementById('post-' + oldPostLink[1]);
  if (post) {
    openDiscussion(post.querySelector('[data-open-discussion]'), { focus: false });
  } else {
    location.replace(new URL('./post/' + oldPostLink[1] + '#discussion', location.href));
  }
}
