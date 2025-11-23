document.addEventListener('DOMContentLoaded', function () {
  // CSRF Token
  const csrfToken = document.querySelector('meta[name="csrf-token"]') ? document.querySelector('meta[name="csrf-token"]').getAttribute('content') : '';

  // ----------------- Notification system -----------------
  function makeNotify(type, text) {
    // type: 'error' (red), 'success' (green), 'dm' (blue)
    const wrap = document.createElement('div'); wrap.className = 'notify notify-' + type; wrap.setAttribute('role', 'status');
    const icon = document.createElement('span'); icon.className = 'notify-icon';
    // clearer glyph choices with emoji fallback
    if (type === 'error') icon.textContent = '⚠';
    else if (type === 'success') icon.textContent = '✅';
    else icon.textContent = '✉';
    const msg = document.createElement('div'); msg.className = 'notify-text'; msg.textContent = text;
    wrap.appendChild(icon); wrap.appendChild(msg);
    document.body.appendChild(wrap);
    // slide down using CSS timing variables
    requestAnimationFrame(() => wrap.classList.add('visible'));

    // read CSS var --notify-duration (e.g. '2.2s' or '2200ms')
    const css = getComputedStyle(document.documentElement);
    const rawDur = (css.getPropertyValue('--notify-duration') || '2.2s').trim();
    let durationMs = rawDur.endsWith('ms') ? parseFloat(rawDur) : parseFloat(rawDur) * 1000;
    // keep DM notifications visible longer so users notice them
    if (type === 'dm') durationMs = Math.max(durationMs, 6000);

    let timeout = setTimeout(hide, durationMs);
    // pause on hover so users can read longer
    wrap.addEventListener('mouseenter', () => { clearTimeout(timeout); });
    wrap.addEventListener('mouseleave', () => { timeout = setTimeout(hide, 900); });

    function hide() { if (!wrap.classList.contains('visible')) return; wrap.classList.remove('visible'); wrap.addEventListener('transitionend', () => wrap.remove()); }

    // return handle if caller wants to close programmatically
    return { el: wrap, close: hide };
  }

  // expose for other handlers
  window.az_notify = makeNotify;
  // ----------------- end notifications -----------------

  // --- Group bar UI ---
  // create a small group bar at top of .messages container
  function ensureGroupBar() {
    // Don't show group bar if on login screen
    if (document.querySelector('.login-screen')) return null;
    let gb = document.querySelector('.group-bar');
    if (gb) return gb;
    gb = document.createElement('div'); gb.className = 'group-bar card'; gb.style.display = 'flex'; gb.style.gap = '8px'; gb.style.alignItems = 'center'; gb.style.overflowX = 'auto'; gb.style.padding = '6px';
    const label = document.createElement('div'); label.className = 'group-bar-label'; label.textContent = 'Groups'; label.style.fontWeight = '700'; label.style.marginRight = '8px';
    gb.appendChild(label);
    const plus = document.createElement('button'); plus.className = 'btn secondary group-create-btn'; plus.textContent = '+'; plus.title = 'Create group';
    gb.appendChild(plus);

    // Insert before .messages, or inside .main if .messages not found
    const container = document.querySelector('.messages');
    if (container) {
      container.parentNode.insertBefore(gb, container);
    } else {
      const main = document.querySelector('.main');
      if (main) main.prepend(gb);
    }

    plus.addEventListener('click', openCreateGroupModal);
    return gb;
  }

  // build group chips from server users/groups on load (will be refreshed via poll users/groups later)
  function renderGroupChip(group) {
    const chip = document.createElement('button'); chip.className = 'group-chip'; chip.style.border = '0'; chip.style.background = 'transparent'; chip.style.padding = '6px 8px'; chip.style.borderRadius = '8px'; chip.style.display = 'flex'; chip.style.alignItems = 'center'; chip.style.gap = '8px';
    const icon = document.createElement('div'); icon.style.width = '28px'; icon.style.height = '28px'; icon.style.borderRadius = '6px'; icon.style.background = 'linear-gradient(90deg,#5865f2, #7289da)'; icon.textContent = (group.name || '?').charAt(0).toUpperCase(); icon.style.display = 'flex'; icon.style.alignItems = 'center'; icon.style.justifyContent = 'center'; icon.style.fontWeight = '700';
    const span = document.createElement('div'); span.textContent = group.name; span.style.fontWeight = '600'; span.style.fontSize = '0.95rem';
    chip.appendChild(icon); chip.appendChild(span);
    chip.addEventListener('click', function () { openGroupChat(group.id, group.name); });
    return chip;
  }

  function openCreateGroupModal() {
    // modal skeleton
    let modal = document.querySelector('.create-group-modal');
    if (!modal) {
      modal = document.createElement('div'); modal.className = 'modal create-group-modal'; modal.innerHTML = '<div class="inner"><h3>Create group</h3><div style="margin-top:8px"><input class="input" id="group_name_input" placeholder="Group name"></div><div style="margin-top:8px"><span id="group_name_status"></span></div><div style="margin-top:12px;display:flex;gap:8px"><button class="btn" id="create_group_submit">Create</button><button class="btn secondary close_group_modal">Cancel</button></div></div>';
      document.body.appendChild(modal);
      modal.querySelector('.close_group_modal').addEventListener('click', () => modal.classList.remove('active'));
      const nameInp = modal.querySelector('#group_name_input'); const status = modal.querySelector('#group_name_status');
      let t = null;
      nameInp.addEventListener('input', function () {
        status.textContent = ''; if (t) clearTimeout(t); t = setTimeout(() => {
          fetch('?action=check_group_name&name=' + encodeURIComponent(nameInp.value)).then(r => r.json()).then(j => {
            if (j.exists) status.textContent = '❌ name taken'; else status.textContent = '✔️ available';
          }).catch(() => status.textContent = '?');
        }, 300);
      });
      modal.querySelector('#create_group_submit').addEventListener('click', function () {
        const name = nameInp.value.trim(); if (!name) { makeNotify('error', 'Enter a group name'); return; }
        // submit as form POST (simple redirect-based create)
        const fd = new FormData(); fd.append('name', name); fd.append('csrf_token', csrfToken);
        fetch('?action=create_group', { method: 'POST', body: fd, credentials: 'same-origin' }).then(r => {
          // server redirects; just reload to see new group
          window.location.reload();
        }).catch(() => makeNotify('error', 'Create failed'));
      });
    }
    modal.classList.add('active');
  }

  let groupPollInterval = null;

  function openGroupChat(groupId, groupName) {
    if (groupPollInterval) clearInterval(groupPollInterval);

    fetch('?action=poll').then(r => r.json()).then(async j => {
      const resp = await fetch(window.location.pathname + '?action=poll');
      const poll = await resp.json().catch(() => null);

      // Initial fetch
      const gm = await fetch('?action=get_group_messages&groupId=' + encodeURIComponent(groupId)).then(r => r.json()).catch(() => []);

      let gmodal = document.querySelector('.group-chat-modal');
      if (!gmodal) {
        gmodal = document.createElement('div'); gmodal.className = 'modal group-chat-modal';
        gmodal.innerHTML = `
          <div class="inner">
            <div style="display:flex;justify-content:space-between;align-items:center">
              <strong id="g_title">Group</strong>
              <div><button class="btn secondary close_group">Close</button></div>
            </div>
            <div class="group-messages" style="margin-top:10px;flex:1;overflow:auto;padding:8px;"></div>
            <div class="group-chat-footer" style="border-top:1px solid rgba(0,0,0,0.06);padding:10px;display:flex;gap:8px;align-items:center">
              <input class="input" id="group_msg_input" placeholder="Message">
              <button class="btn" id="group_msg_send">Send</button>
            </div>
          </div>`;
        document.body.appendChild(gmodal);

        // Close handler
        gmodal.querySelector('.close_group').addEventListener('click', () => {
          gmodal.classList.remove('active');
          if (groupPollInterval) clearInterval(groupPollInterval);
        });
      }
      gmodal.classList.add('active');

      const list = gmodal.querySelector('.group-messages');
      list.innerHTML = '';

      const pollResp = j || {};
      const groupsFromPoll = (pollResp.groups || []);
      const currentUserId = pollResp.currentUserId || null;
      const groupMeta = groupsFromPoll.find(x => x.id === groupId);
      const amMember = groupMeta && Array.isArray(groupMeta.members) && currentUserId && groupMeta.members.indexOf(currentUserId) !== -1;

      if (!amMember) { showNotMemberPopup(); return; }

      // Helper to render a message
      const renderMsg = (m) => {
        const bubble = document.createElement('div'); bubble.className = 'bubble fade-in';
        const isMe = (m.userId && currentUserId && m.userId === currentUserId);
        const isAdmin = groupMeta && groupMeta.admins && groupMeta.admins.includes(currentUserId);
        if (isMe) bubble.classList.add('me');

        const meta = document.createElement('div'); meta.className = 'meta';
        meta.style.display = 'flex'; meta.style.justifyContent = 'space-between';
        const nameSpan = document.createElement('span'); nameSpan.textContent = m.username || '';
        meta.appendChild(nameSpan);

        if (isMe || isAdmin) {
          const delBtn = document.createElement('button'); delBtn.className = 'delete-btn'; delBtn.innerHTML = '🗑'; delBtn.title = 'Delete message';
          delBtn.onclick = function (e) {
            e.stopPropagation();
            if (!confirm('Delete this message?')) return;
            const fd = new FormData(); fd.append('id', m.id); fd.append('csrf_token', csrfToken);
            fetch('?action=delete_group_message', { method: 'POST', body: fd, credentials: 'same-origin' }).then(r => r.json()).then(res => {
              if (res.ok) { bubble.remove(); } else { makeNotify('error', 'Delete failed'); }
            });
          };
          meta.appendChild(delBtn);
        }

        const body = document.createElement('div'); body.className = 'body'; body.textContent = m.text || '';
        const time = document.createElement('div'); time.className = 'time'; time.textContent = m.createdAt || '';
        bubble.appendChild(meta); bubble.appendChild(body); bubble.appendChild(time);
        list.appendChild(bubble);
      };

      // Render initial messages
      gm.forEach(renderMsg);
      list.scrollTop = list.scrollHeight;

      // Set title
      const titleEl = gmodal.querySelector('#g_title');
      if (groupName) titleEl.textContent = groupName; else {
        const groups = (poll && poll.groups) ? poll.groups : [];
        const mg = groups.find(x => x.id === groupId);
        titleEl.textContent = mg ? mg.name : ('Group ' + groupId);
      }

      // Send Logic
      const sendBtn = gmodal.querySelector('#group_msg_send');
      const input = gmodal.querySelector('#group_msg_input');

      // Remove old listeners by cloning
      const newSendBtn = sendBtn.cloneNode(true);
      sendBtn.parentNode.replaceChild(newSendBtn, sendBtn);

      newSendBtn.onclick = function () {
        const text = input.value.trim();
        if (!text) return;
        const fd = new FormData();
        fd.append('groupId', groupId);
        fd.append('text', text);
        fd.append('csrf_token', csrfToken);

        fetch('?action=group_message', { method: 'POST', body: fd, credentials: 'same-origin' })
          .then(r => r.json())
          .then(j => {
            if (j && j.ok) {
              renderMsg(j.msg);
              input.value = '';
              list.scrollTop = list.scrollHeight;
            } else if (j && j.error === 'not_member') {
              showNotMemberPopup();
            } else {
              makeNotify('error', 'Send failed');
            }
          })
          .catch(() => makeNotify('error', 'Send failed'));
      };

      // Start Polling
      let lastPollTime = new Date().toISOString();
      groupPollInterval = setInterval(async () => {
        if (!gmodal.classList.contains('active')) {
          clearInterval(groupPollInterval);
          return;
        }
        try {
          const newMsgs = await fetch('?action=get_group_messages&groupId=' + encodeURIComponent(groupId) + '&since=' + encodeURIComponent(lastPollTime))
            .then(r => r.json());

          if (newMsgs && newMsgs.length > 0) {
            let added = false;
            const wasAtBottom = list.scrollHeight - list.scrollTop <= list.clientHeight + 50;

            for (const m of newMsgs) {
              if (m.createdAt > lastPollTime) lastPollTime = m.createdAt;
              renderMsg(m);
              added = true;
            }

            if (added && wasAtBottom) list.scrollTop = list.scrollHeight;
          }
        } catch (e) { console.warn('Group poll failed', e); }
      }, 1500);

    }).catch((e) => { console.error(e); makeNotify('error', 'Could not open group'); });
  }

  // ensure group bar exists on load
  try { ensureGroupBar(); } catch (e) { }

  // convert any existing DM list items into bubble format for consistent look
  (function normalizeExistingDMs() {
    try {
      const rightCard = document.querySelector('.right .card');
      if (!rightCard) return;
      // find the last child div which contains DM entries
      const divs = Array.from(rightCard.querySelectorAll(':scope > div'));
      let dmContainer = null;
      if (divs.length) dmContainer = divs[divs.length - 1];
      if (!dmContainer) return;
      const children = Array.from(dmContainer.children);
      if (children.length === 0) return;
      // replace simple entries with bubble nodes
      for (const ch of children) {
        const text = ch.textContent || '';
        const bubble = document.createElement('div'); bubble.className = 'bubble';
        const meta = document.createElement('div'); meta.className = 'meta'; meta.textContent = text.split('\n')[0] || '';
        const body = document.createElement('div'); body.className = 'body'; body.textContent = text.split('\n').slice(1).join('\n') || '';
        bubble.appendChild(meta); bubble.appendChild(body);
        dmContainer.replaceChild(bubble, ch);
      }
    } catch (e) { console.warn && console.warn('[azcord] normalizeExistingDMs failed', e); }
  })();

  // Utility: build the group bar from an array of groups and currentUserId
  function rebuildGroupBar(groups, currentUserId) {
    try {
      const gb = ensureGroupBar();
      // remove old chips but preserve label (idx 0) and create button (idx 1)
      Array.from(gb.children).forEach(function (ch, idx) { if (idx >= 2) ch.remove(); });
      for (const g of groups) {
        const chip = renderGroupChip(g);
        // mark if user is member
        const isMember = Array.isArray(g.members) && currentUserId && g.members.indexOf(currentUserId) !== -1;
        if (!isMember) chip.style.opacity = '0.6';
        // attach a small badge if admin
        const isAdmin = Array.isArray(g.admins) && currentUserId && g.admins.indexOf(currentUserId) !== -1;
        if (isAdmin) { const gear = document.createElement('span'); gear.textContent = '⚙'; gear.className = 'group-gear'; gear.style.marginLeft = '6px'; gear.style.fontSize = '0.9rem'; gear.title = 'Group settings'; gear.addEventListener('click', function (ev) { ev.stopPropagation(); openGroupSettings(g.id); }); chip.appendChild(gear); }
        gb.appendChild(chip);
      }
    } catch (e) { console.warn && console.warn('[azcord] rebuildGroupBar failed', e); }
  }

  // show not-member popup (yellow glow, rounded border)
  function showNotMemberPopup() {
    let p = document.querySelector('.not-member-popup');
    if (!p) {
      p = document.createElement('div'); p.className = 'not-member-popup card'; p.innerHTML = '<div style="display:flex;align-items:center;gap:10px"><div style="font-size:1.6rem;color:#b46b00">!</div><div><strong>Not a member</strong><div class="muted">You are not a member of this group.</div></div></div><div style="margin-top:8px;text-align:right"><button class="btn secondary close-not-member">Close</button></div>';
      document.body.appendChild(p);
      p.querySelector('.close-not-member').addEventListener('click', () => p.classList.remove('active'));
    }
    p.classList.add('active');
    // auto-hide after 4s
    setTimeout(() => { if (p) p.classList.remove('active'); }, 4000);
  }


  // open group settings modal (admin-only)
  function openGroupSettings(groupId) {
    // fetch groups from server-side via poll endpoint (fast)
    fetch('?action=poll').then(r => r.json()).then(j => {
      const group = (j.groups || []).find(x => x.id === groupId);
      if (!group) { makeNotify('error', 'Group not found'); return; }

      let m = document.querySelector('.group-settings-modal');
      if (!m) {
        m = document.createElement('div'); m.className = 'modal group-settings-modal';
        m.innerHTML = `
          <div class="inner settings-inner">
            <div class="settings-header">
              <h3>Group Settings</h3>
              <button class="btn secondary close-gs">✕</button>
            </div>
            <div class="settings-tabs">
              <button class="tab-btn active" data-tab="overview">Overview</button>
              <button class="tab-btn" data-tab="members">Members</button>
            </div>
            <div class="settings-content">
              <div id="tab_overview" class="tab-pane active">
                <div class="form-group">
                  <label>Group Name</label>
                  <div style="display:flex;gap:8px">
                    <input class="input" id="gs_rename_input" value="">
                    <button class="btn" id="gs_rename_submit">Save</button>
                  </div>
                </div>
                <div class="danger-zone">
                  <h4>Danger Zone</h4>
                  <button class="btn danger" id="gs_leave">Leave Group</button>
                </div>
              </div>
              <div id="tab_members" class="tab-pane">
                <div class="add-member-box">
                  <input class="input" id="gs_add_search" placeholder="Search users to add...">
                  <div id="gs_search_results" class="search-results"></div>
                </div>
                <div class="member-list-header">
                  <span>${(group.members || []).length} Members</span>
                </div>
                <div id="gs_member_list" class="member-list"></div>
              </div>
            </div>
          </div>`;
        document.body.appendChild(m);
        m.querySelector('.close-gs').addEventListener('click', () => m.classList.remove('active'));

        // Tab switching logic
        m.querySelectorAll('.tab-btn').forEach(b => {
          b.addEventListener('click', () => {
            m.querySelectorAll('.tab-btn').forEach(btn => btn.classList.remove('active'));
            m.querySelectorAll('.tab-pane').forEach(p => p.classList.remove('active'));
            b.classList.add('active');
            m.querySelector('#tab_' + b.dataset.tab).classList.add('active');
          });
        });
      }

      // Populate Overview
      m.querySelector('#gs_rename_input').value = group.name;

      // Wire Rename
      const renameBtn = m.querySelector('#gs_rename_submit');
      // remove old listener if any (cloning replaces it)
      const newRenameBtn = renameBtn.cloneNode(true);
      renameBtn.parentNode.replaceChild(newRenameBtn, renameBtn);
      newRenameBtn.addEventListener('click', function () {
        const name = m.querySelector('#gs_rename_input').value.trim();
        if (!name) return makeNotify('error', 'Enter a name');
        const fd = new FormData(); fd.append('groupId', groupId); fd.append('name', name); fd.append('csrf_token', csrfToken);
        fetch('?action=rename_group', { method: 'POST', body: fd, credentials: 'same-origin' }).then(r => r.json()).then(res => {
          if (res.ok) { makeNotify('success', 'Renamed'); /* rebuild group bar on next poll */ }
          else makeNotify('error', res.error || 'rename failed');
        }).catch(() => makeNotify('error', 'rename failed'));
      });

      // Wire Leave
      const leaveBtn = m.querySelector('#gs_leave');
      const newLeaveBtn = leaveBtn.cloneNode(true);
      leaveBtn.parentNode.replaceChild(newLeaveBtn, leaveBtn);
      newLeaveBtn.addEventListener('click', function () {
        if (!confirm('Are you sure you want to leave this group?')) return;
        const fd = new FormData(); fd.append('groupId', groupId); fd.append('csrf_token', csrfToken);
        fetch('?action=leave_group', { method: 'POST', body: fd, credentials: 'same-origin' }).then(r => r.json()).then(res => {
          if (res.ok) { makeNotify('success', 'Left group'); m.classList.remove('active'); }
          else makeNotify('error', res.error || 'leave failed');
        }).catch(() => makeNotify('error', 'leave failed'));
      });

      // Populate Members List
      const memberList = m.querySelector('#gs_member_list');
      const allUsers = j.users || [];
      const members = group.members || [];
      const admins = group.admins || [];
      const idToName = {}; for (const u of allUsers) idToName[u.id] = u.username;

      function renderMembers() {
        memberList.innerHTML = '';
        members.forEach(mid => {
          const u = allUsers.find(x => x.id === mid) || { id: mid, username: 'Unknown' };
          const isAdmin = admins.includes(mid);
          const row = document.createElement('div'); row.className = 'member-row';
          row.innerHTML = `
            <div class="member-info">
              <div class="avatar-small"><img src="${u.avatar || 'data:image/svg+xml,<svg xmlns=%22http://www.w3.org/2000/svg%22/>'}" onerror="this.style.display='none'"></div>
              <div class="member-name">
                ${u.username}
                ${isAdmin ? '<span class="badge admin-badge">Admin</span>' : ''}
              </div>
            </div>
            <div class="member-actions">
              ${!isAdmin ? `<button class="btn icon-btn promote-btn" title="Make Admin">⬆</button>` : ''}
              ${isAdmin && admins.length > 1 ? `<button class="btn icon-btn demote-btn" title="Remove Admin">⬇</button>` : ''}
              <button class="btn icon-btn danger kick-btn" title="Remove Member">✕</button>
            </div>
          `;

          // Wire actions
          if (!isAdmin) {
            row.querySelector('.promote-btn').addEventListener('click', () => {
              const currentAdminNames = admins.map(a => idToName[a]).filter(n => n);
              const newAdminList = [...currentAdminNames, u.username];
              const fd = new FormData(); fd.append('groupId', groupId); fd.append('usernames', newAdminList.join(',')); fd.append('csrf_token', csrfToken);
              fetch('?action=set_admins', { method: 'POST', body: fd, credentials: 'same-origin' }).then(r => r.json()).then(res => {
                if (res.ok) { makeNotify('success', 'Promoted'); admins.push(mid); renderMembers(); }
                else makeNotify('error', res.error);
              });
            });
          }
          if (isAdmin && admins.length > 1) {
            row.querySelector('.demote-btn').addEventListener('click', () => {
              const newAdmins = admins.filter(a => a !== mid).map(a => idToName[a]).filter(n => n);
              const fd = new FormData(); fd.append('groupId', groupId); fd.append('usernames', newAdmins.join(',')); fd.append('csrf_token', csrfToken);
              fetch('?action=set_admins', { method: 'POST', body: fd, credentials: 'same-origin' }).then(r => r.json()).then(res => {
                if (res.ok) { makeNotify('success', 'Demoted'); const idx = admins.indexOf(mid); if (idx !== -1) admins.splice(idx, 1); renderMembers(); }
                else makeNotify('error', res.error);
              });
            });
          }

          row.querySelector('.kick-btn').addEventListener('click', () => {
            if (!confirm(`Remove ${u.username}?`)) return;
            const fd = new FormData(); fd.append('groupId', groupId); fd.append('username', u.username); fd.append('csrf_token', csrfToken);
            fetch('?action=remove_member', { method: 'POST', body: fd, credentials: 'same-origin' }).then(r => r.json()).then(res => {
              if (res.ok) { makeNotify('success', 'Removed'); const idx = members.indexOf(mid); if (idx !== -1) members.splice(idx, 1); renderMembers(); }
              else makeNotify('error', res.error);
            });
          });

          memberList.appendChild(row);
        });
      }
      renderMembers();

      // Search & Add Member Logic
      const searchInp = m.querySelector('#gs_add_search');
      const searchRes = m.querySelector('#gs_search_results');
      let searchTimer = null;

      searchInp.addEventListener('input', () => {
        clearTimeout(searchTimer);
        const q = searchInp.value.trim().toLowerCase();
        if (!q) { searchRes.innerHTML = ''; return; }

        searchTimer = setTimeout(() => {
          const matches = allUsers.filter(u =>
            u.username.toLowerCase().includes(q) && !members.includes(u.id)
          );
          searchRes.innerHTML = '';
          if (matches.length === 0) {
            searchRes.innerHTML = '<div class="no-results">No users found</div>';
            return;
          }
          matches.forEach(u => {
            const item = document.createElement('div'); item.className = 'search-item';
            item.textContent = u.username;
            item.addEventListener('click', () => {
              const fd = new FormData(); fd.append('groupId', groupId); fd.append('username', u.username); fd.append('csrf_token', csrfToken);
              fetch('?action=add_member', { method: 'POST', body: fd, credentials: 'same-origin' }).then(r => r.json()).then(res => {
                if (res.ok) {
                  makeNotify('success', 'Added');
                  members.push(u.id);
                  renderMembers();
                  searchInp.value = '';
                  searchRes.innerHTML = '';
                }
                else makeNotify('error', res.error);
              });
            });
            searchRes.appendChild(item);
          });
        }, 300);
      });

      // Close search when clicking outside
      document.addEventListener('click', (e) => {
        if (!e.target.closest('.add-member-box')) searchRes.innerHTML = '';
      });

      m.classList.add('active');
    }).catch(() => makeNotify('error', 'Could not load settings'));
  }


  // image preview for post image input
  // Consolidated file input wiring and preview. Works for avatar and post image inputs.
  function wireFileInput(inp) {
    if (!inp) return;
    const form = inp.closest('form');
    const previewContainer = form ? form.querySelector('.file-preview') : inp.parentElement;
    inp.addEventListener('change', function (e) {
      const file = e.target.files && e.target.files[0];
      // remove previous preview
      if (previewContainer) { const old = previewContainer.querySelector('.preview-wrap'); if (old) old.remove(); }
      if (!file) return;
      const wrap = document.createElement('span'); wrap.className = 'preview-wrap fade-in';
      const preview = document.createElement('img'); preview.className = 'preview'; preview.alt = 'preview'; preview.src = URL.createObjectURL(file);
      const remove = document.createElement('button'); remove.className = 'preview-remove'; remove.type = 'button'; remove.title = 'Remove'; remove.innerHTML = '✕';
      remove.addEventListener('click', function () { try { inp.value = ''; } catch (e) { }; wrap.remove(); });
      wrap.appendChild(preview); wrap.appendChild(remove);
      if (previewContainer) previewContainer.appendChild(wrap);
    });
    // removed manual label click handler to prevent double-trigger
  }
  document.querySelectorAll('input[type=file]').forEach(wireFileInput);

  // AJAX for post creation (progressive enhancement)
  const postForm = document.querySelector('form[action="?action=create_post"]');
  if (postForm) postForm.addEventListener('submit', function (e) {
    e.preventDefault();
    const fd = new FormData(postForm);
    // optimistic UI: clone values and render a temp post
    try {
      const tempText = postForm.querySelector('textarea[name="text"]').value;
      const container = document.querySelector('.messages');
      const temp = document.createElement('div'); temp.className = 'post'; temp.innerHTML = '<div class="meta"><div class="avatar"></div><div><strong>You</strong><div class="muted small">just now</div></div></div><div>' + (tempText ? tempText.replace(/</g, '&lt;') : '') + '</div>';
      container.insertBefore(temp, container.firstChild);
    } catch (e) { }
    fetch('?action=create_post', { method: 'POST', body: fd }).then(r => {
      if (r.redirected) window.location = r.url; else window.location.reload();
    }).catch(() => postForm.submit());
  });

  // Login form validations and slide-down error
  const loginForm = document.querySelector('form[action="?action=login"]');
  if (loginForm) {
    loginForm.addEventListener('submit', function (e) {
      const u = loginForm.querySelector('input[name="username"]');
      const p = loginForm.querySelector('input[name="password"]');
      let bad = false;
      [u, p].forEach(el => el.classList.remove('input-error'));
      if (!u.value.trim()) { u.classList.add('input-error'); bad = true; }
      if (!p.value.trim()) { p.classList.add('input-error'); bad = true; }
      if (bad) { e.preventDefault(); if (!u.value.trim() || !p.value.trim()) makeNotify('error', 'Incorrect username or password.'); }
    });
  }

  // Signup username availability check (real-time)
  const signupForm = document.querySelector('form[action="?action=signup"]');
  if (signupForm) {
    const uname = signupForm.querySelector('input[name="username"]');
    // ensure the username input is wrapped so we can absolutely position the status glyph
    let wrapper = uname.parentNode;
    if (!wrapper.classList || !wrapper.classList.contains('uname-wrapper')) {
      const w = document.createElement('div'); w.className = 'uname-wrapper';
      uname.parentNode.insertBefore(w, uname); w.appendChild(uname);
      wrapper = w;
    }
    const statusEl = document.createElement('span'); statusEl.className = 'uname-status'; wrapper.appendChild(statusEl);
    let checkTimer = null;
    uname.addEventListener('input', function () {
      statusEl.textContent = ''; if (checkTimer) clearTimeout(checkTimer);
      checkTimer = setTimeout(() => {
        // simple availability check and glyph update
        fetch('?action=check_username&username=' + encodeURIComponent(uname.value)).then(r => r.json()).then(j => {
          if (j.exists) { statusEl.textContent = '❌ taken'; statusEl.style.color = '#ff6b6b'; }
          else { statusEl.textContent = '✔️ free'; statusEl.style.color = '#38d39f'; }
        });
      }, 300);
    });
  }

  // Deletion Logic (Delegated)
  document.addEventListener('click', function (e) {
    // Post Delete
    if (e.target.closest('.post-delete-btn')) {
      if (!confirm('Delete this post?')) return;
      const btn = e.target.closest('.post-delete-btn');
      const post = btn.closest('.post');
      const id = post.dataset.id;
      const fd = new FormData(); fd.append('id', id); fd.append('csrf_token', csrfToken);
      fetch('?action=delete_post', { method: 'POST', body: fd }).then(r => r.json()).then(res => {
        if (res.ok) { post.style.opacity = '0'; setTimeout(() => post.remove(), 200); }
        else makeNotify('error', 'Delete failed');
      });
    }

    // Comment Delete
    if (e.target.closest('.comment-delete-btn')) {
      if (!confirm('Delete this comment?')) return;
      const btn = e.target.closest('.comment-delete-btn');
      const row = btn.closest('.comment-row'); // or div if structure differs
      const id = btn.dataset.id;
      const fd = new FormData(); fd.append('id', id); fd.append('csrf_token', csrfToken);
      fetch('?action=delete_comment', { method: 'POST', body: fd }).then(r => r.json()).then(res => {
        if (res.ok) { row.remove(); }
        else makeNotify('error', 'Delete failed');
      });
    }

    // DM Delete
    if (e.target.closest('.dm-delete-btn')) {
      if (!confirm('Delete this message?')) return;
      const btn = e.target.closest('.dm-delete-btn');
      const bubble = btn.closest('.dm-bubble');
      const id = bubble.dataset.id;
      const fd = new FormData(); fd.append('id', id); fd.append('csrf_token', csrfToken);
      fetch('?action=delete_dm', { method: 'POST', body: fd }).then(r => r.json()).then(res => {
        if (res.ok) { bubble.remove(); }
        else makeNotify('error', 'Delete failed');
      });
    }
  });

  // Signup Form Submit
  if (signupForm) {
    signupForm.addEventListener('submit', function (e) {
      const u = signupForm.querySelector('input[name="username"]');
      const p = signupForm.querySelector('input[name="password"]');
      [u, p].forEach(el => el.classList.remove('input-error'));
      let bad = false; if (!u.value.trim()) { u.classList.add('input-error'); bad = true; } if (!p.value.trim()) { p.classList.add('input-error'); bad = true; }
      if (bad) { e.preventDefault(); makeNotify('error', 'Please fill required fields.'); }
    });
  }

  // If redirected after successful login, show success notification
  if (window.location.search.indexOf('just=login_ok') !== -1) makeNotify('success', 'Successfully Logged In');
  // show success on logout
  if (window.location.search.indexOf('just=logout_ok') !== -1) makeNotify('success', 'Successfully Logged Out');
  // if server returned bad credentials flag, show error notify
  if (window.location.search.indexOf('err=badcreds') !== -1) makeNotify('error', 'Incorrect username or password.');



  // Polling for new DMs / posts
  // start from now so we only receive items created after page load
  let lastPoll = new Date().toISOString();
  // keep track of DM ids we've already shown/marked to avoid duplicates
  const _notifiedDmIds = new Set();
  // pause polling when page is not visible to avoid background requests
  let shouldPoll = true;
  // simple exponential backoff on repeated errors (ms)
  let pollErrorCount = 0;
  const POLL_BASE = 2000;
  const POLL_MAX = 30000;

  document.addEventListener('visibilitychange', function () {
    shouldPoll = !document.hidden;
    if (shouldPoll) {
      // resume immediately when tab becomes visible
      try { console.debug && console.debug('[azcord] visibility -> visible, resuming poll'); } catch (e) { }
      // reset error count so we don't wait long after returning
      pollErrorCount = 0;
      // start a poll right away
      setTimeout(doPoll, 50);
    } else {
      try { console.debug && console.debug('[azcord] visibility -> hidden, pausing poll'); } catch (e) { }
    }
  });

  async function doPoll() {
    if (!shouldPoll) {
      // schedule a light check to see when visibility changes
      return;
    }
    // debug: indicate poll fired
    try { console.debug && console.debug('[azcord] doPoll -> requesting ?action=poll'); } catch (e) { }
    try {
      const res = await fetch('?action=poll&since=' + encodeURIComponent(lastPoll), { credentials: 'same-origin' });
      const j = await res.json().catch(() => null);
      console.debug && console.debug('[azcord] poll response', j);
      if (!j) {
        throw new Error('empty-poll-response');
      }
      // on success reset error counter/backoff
      pollErrorCount = 0;
      // handle dms
      if (j.dms && j.dms.length > 0) {
        const receivedIds = j.dms.map(x => x && x.id ? x.id : '(no-id)');
        console.debug && console.debug('[azcord] received dms ids', receivedIds);
        // collect ids to batch-set notify after processing
        const toNotifyIds = [];
        for (const dm of j.dms) {
          if (!dm || !dm.id) continue;
          if (_notifiedDmIds.has(dm.id)) { console.debug && console.debug('[azcord] skipping already-notified dm', dm.id); continue; }
          _notifiedDmIds.add(dm.id);
          toNotifyIds.push(dm.id);
          // show notification and pulse the DM toggle briefly
          makeNotify('dm', dm.fromUsername + ' sent you a DM');
          const dmBtn = document.querySelector('.dm-toggle');
          if (dmBtn) { dmBtn.classList.add('pulse-request'); setTimeout(() => dmBtn.classList.remove('pulse-request'), 1200); }
          // insert DM to the top of the right panel list if present
          try {
            const rightList = document.querySelector('.dm-list');
            if (rightList) {
              const bubble = document.createElement('div'); bubble.className = 'dm-bubble fade-in';

              const meta = document.createElement('div'); meta.className = 'dm-meta';
              // construct "From -> To"
              const fromStrong = document.createElement('strong'); fromStrong.textContent = dm.fromUsername || '';
              const arrow = document.createElement('span'); arrow.className = 'muted'; arrow.textContent = ' → ';
              const toStrong = document.createElement('strong'); toStrong.textContent = dm.toUsername || '';
              const time = document.createElement('span'); time.className = 'dm-time'; time.textContent = dm.createdAt || '';

              meta.appendChild(fromStrong);
              meta.appendChild(arrow);
              meta.appendChild(toStrong);
              meta.appendChild(time);

              // DM delete button
              if (dm.fromId === j.currentUserId) {
                const delBtn = document.createElement('button'); delBtn.className = 'delete-btn'; delBtn.innerHTML = '🗑';
                delBtn.onclick = function (e) {
                  e.stopPropagation();
                  if (!confirm('Delete DM?')) return;
                  const fd = new FormData(); fd.append('id', dm.id); fd.append('csrf_token', csrfToken);
                  fetch('?action=delete_dm', { method: 'POST', body: fd }).then(r => r.json()).then(res => {
                    if (res.ok) bubble.remove(); else makeNotify('error', 'Delete failed');
                  });
                };
                meta.appendChild(delBtn);
              }

              const body = document.createElement('div'); body.className = 'dm-body'; body.textContent = dm.text || '';

              bubble.appendChild(meta); bubble.appendChild(body);

              // insert at top
              if (rightList.firstChild) rightList.insertBefore(bubble, rightList.firstChild);
              else rightList.appendChild(bubble);
            }
          } catch (e) { }
        }
        // batch mark as notified (best-effort) — include credentials so session cookies are sent when hosted
        if (toNotifyIds.length > 0) {
          try {
            const sn = await fetch('?action=set_notify', { method: 'POST', body: new URLSearchParams({ ids: toNotifyIds.join(','), csrf_token: csrfToken }), credentials: 'same-origin' });
            if (!sn.ok) console.warn && console.warn('[azcord] set_notify returned not ok', sn.status);
          } catch (err) { console.warn && console.warn('[azcord] set_notify failed', err); }
        }
      }
      // refresh people menu if server returned lightweight users list
      if (j.users && j.users.length > 0) {
        try {
          const left = document.querySelector('.left-menu .left-menu-inner');
          if (left) {
            // rebuild only the dynamic portion (skip the first card header)
            const header = left.querySelector('.card');
            // remove other children
            Array.from(left.children).forEach(function (ch) { if (ch !== header) ch.remove(); });
            // create a container for users
            const usersWrap = document.createElement('div');
            for (const u of j.users) {
              const row = document.createElement('div'); row.className = 'user-row';
              const avwrap = document.createElement('div'); avwrap.className = 'avatar-small';
              if (u.avatar) { const img = document.createElement('img'); img.loading = 'lazy'; img.alt = u.username + "'s avatar"; img.src = u.avatar; avwrap.appendChild(img); }
              const meta = document.createElement('div'); meta.className = 'user-meta';
              const a = document.createElement('a'); a.href = '?view=user&username=' + encodeURIComponent(u.username); a.textContent = u.username; a.style.color = 'inherit'; a.style.textDecoration = 'none';
              const status = document.createElement('div'); status.className = 'status';
              const lastOnline = u.lastOnline ? new Date(u.lastOnline) : null;
              const isOnline = lastOnline && (Date.now() - lastOnline.getTime() < 5 * 60 * 1000);
              if (isOnline) { const sp = document.createElement('span'); sp.className = 'badge online'; sp.textContent = 'Online'; status.appendChild(sp); }
              else { const sp = document.createElement('span'); sp.className = 'badge offline'; sp.textContent = 'Last: ' + (u.lastOnline ? (new Date(u.lastOnline).getFullYear() + '-' + String(new Date(u.lastOnline).getMonth() + 1).padStart(2, '0') + '-' + String(new Date(u.lastOnline).getDate()).padStart(2, '0') + ' ' + String(new Date(u.lastOnline).getHours()).padStart(2, '0') + ':' + String(new Date(u.lastOnline).getMinutes()).padStart(2, '0')) : 'never'); status.appendChild(sp); }
              meta.appendChild(a); meta.appendChild(status);
              row.appendChild(avwrap); row.appendChild(meta);
              usersWrap.appendChild(row);
            }
            left.appendChild(usersWrap);
          }
        } catch (e) { console.warn && console.warn('[azcord] refresh people menu failed', e); }
      }
      // refresh group bar if server returned groups
      if (j.groups) {
        try { rebuildGroupBar(j.groups, j.currentUserId); } catch (e) { console.warn && console.warn('[azcord] rebuildGroupBar failed', e); }
      }
      // handle new posts pushed by server since lastPoll
      if (j.newPosts && j.newPosts.length > 0) {
        try {
          const container = document.querySelector('.messages');
          // insert newest posts at top: iterate from end to start
          for (let i = j.newPosts.length - 1; i >= 0; i--) {
            const p = j.newPosts[i];
            const post = document.createElement('div'); post.className = 'post'; post.dataset.postId = p.id;
            // meta
            const meta = document.createElement('div'); meta.className = 'meta';
            const avatar = document.createElement('div'); avatar.className = 'avatar';
            meta.appendChild(avatar);
            const right = document.createElement('div');
            const a = document.createElement('a'); a.href = '?view=user&username=' + encodeURIComponent(p.username); a.style.color = 'inherit'; a.style.textDecoration = 'none';
            const strong = document.createElement('strong'); strong.textContent = p.username; a.appendChild(strong);
            const ts = document.createElement('div'); ts.className = 'muted small'; ts.setAttribute('data-ts', p.createdAt); ts.textContent = p.createdAt;
            right.appendChild(a); right.appendChild(ts);

            // Post delete button
            if (p.userId === j.currentUserId) {
              const delBtn = document.createElement('button'); delBtn.className = 'delete-btn'; delBtn.innerHTML = '🗑';
              delBtn.onclick = function (e) {
                e.stopPropagation();
                if (!confirm('Delete post?')) return;
                const fd = new FormData(); fd.append('id', p.id); fd.append('csrf_token', csrfToken);
                fetch('?action=delete_post', { method: 'POST', body: fd }).then(r => r.json()).then(res => {
                  if (res.ok) post.remove(); else makeNotify('error', 'Delete failed');
                });
              };
              right.appendChild(delBtn);
            }

            meta.appendChild(right);
            post.appendChild(meta);
            // text
            const txt = document.createElement('div');
            if (p.text) {
              p.text.split('\n').forEach((line, idx) => { txt.appendChild(document.createTextNode(line)); if (idx < p.text.split('\n').length - 1) txt.appendChild(document.createElement('br')); });
            }
            post.appendChild(txt);
            // image
            if (p.imagePath) { const img = document.createElement('img'); img.loading = 'lazy'; img.alt = 'post image'; img.src = p.imagePath; post.appendChild(img); }
            // comments placeholder (we'll insert posts just below the "Create post" card)
            // Prefer inserting before the first existing .post (so new posts appear at top of feed under the composer)
            const firstPost = container.querySelector('.post');
            if (firstPost) container.insertBefore(post, firstPost);
            else {
              // if there are no existing posts, try to insert after the create_post form card
              const createForm = document.querySelector('form[action="?action=create_post"]');
              if (createForm) {
                const card = createForm.closest('.card');
                if (card && card.parentNode === container) {
                  // insert after the card
                  if (card.nextSibling) container.insertBefore(post, card.nextSibling); else container.appendChild(post);
                } else {
                  container.insertBefore(post, container.firstChild);
                }
              } else {
                container.insertBefore(post, container.firstChild);
              }
            }
            // attach fade-in and small elevation for new posts
            post.classList.add('fade-in');
            // attach comment handler to the post's form if present
            const commentForm = post.querySelector('form[action="?action=comment"]');
            if (commentForm) {
              commentForm.addEventListener('submit', function (ev) { ev.preventDefault(); const fd = new FormData(commentForm); fetch('?action=comment', { method: 'POST', body: fd }).then(() => window.location.reload()).catch(() => commentForm.submit()); });
            }
            // format timestamps for the new post
            const newTsEls = post.querySelectorAll('[data-ts]'); newTsEls.forEach(function (el) { const s = fmtTS(el.getAttribute('data-ts')); if (s) el.textContent = s; });
          }
        } catch (e) { console.warn && console.warn('[azcord] render newPosts failed', e); }
      }
      // handle new comments
      if (j.newComments && j.newComments.length > 0) {
        try {
          for (const c of j.newComments) {
            try {
              const postEl = document.querySelector('.post[data-post-id="' + c.postId + '"]');
              if (!postEl) continue;
              const div = document.createElement('div'); div.className = 'muted small';
              const strong = document.createElement('strong'); strong.textContent = c.username; div.appendChild(strong);
              div.appendChild(document.createTextNode(': ' + (c.text || '')));
              const span = document.createElement('span'); span.className = 'muted-2'; span.setAttribute('data-ts', c.createdAt); span.textContent = c.createdAt; div.appendChild(span);
              postEl.appendChild(div);
              // format timestamp
              const s = fmtTS(span.getAttribute('data-ts')); if (s) span.textContent = s;
            } catch (e) { }
          }
        } catch (e) { console.warn && console.warn('[azcord] render newComments failed', e); }
      }
      // update lastPoll to now
      lastPoll = new Date().toISOString();
    } catch (err) {
      console.warn && console.warn('[azcord] poll error', err);
      // increase error count to apply backoff
      pollErrorCount = Math.min(pollErrorCount + 1, 10);
    }
    // compute next delay (exponential backoff when errors), but still small when healthy
    const delay = Math.min(POLL_BASE * Math.pow(2, pollErrorCount), POLL_MAX);
    // if page is hidden, don't schedule polling
    if (!shouldPoll) return;
    setTimeout(doPoll, delay);
  }
  // kick off first poll shortly after load
  setTimeout(doPoll, POLL_BASE);

  // AJAX for comments
  document.querySelectorAll('form[action="?action=comment"]').forEach(function (f) {
    f.addEventListener('submit', function (e) {
      e.preventDefault();
      const fd = new FormData(f);
      fetch('?action=comment', { method: 'POST', body: fd }).then(() => window.location.reload()).catch(() => f.submit());
    });
  });

  // modal image viewer
  const modal = document.createElement('div'); modal.className = 'modal'; modal.innerHTML = '<div class="inner"><img src="#" alt="preview"><div style="text-align:right;margin-top:8px"><button class="btn secondary close">Close</button></div></div>';
  document.body.appendChild(modal);
  modal.querySelector('.close').addEventListener('click', () => modal.classList.remove('active'));
  document.body.addEventListener('click', function (e) {
    const t = e.target.closest('img'); if (!t) return;
    if (t.closest('.post')) { modal.querySelector('img').src = t.src; modal.classList.add('active'); }
  });

  // DM item click to show convo
  document.querySelectorAll('.dm-item').forEach(function (it) { it.addEventListener('click', function () { document.querySelectorAll('.dm-item').forEach(x => x.classList.remove('active')); it.classList.add('active'); const target = it.getAttribute('data-target'); document.querySelectorAll('.dm-convo').forEach(c => c.style.display = 'none'); const el = document.querySelector('#' + target); if (el) el.style.display = 'block'; }); });

  // like button toggle
  // legacy like toggles removed; use like-btn handler for server-backed likes
  document.body.addEventListener('click', function (e) {
    const btn = e.target.closest('.like-btn'); if (!btn) return;
    const postId = btn.getAttribute('data-post-id'); if (!postId) return;
    // optimistic UI: increment visually, then reconcile with server
    const countEl = btn.parentElement.querySelector('.like-count');
    let prev = parseInt(countEl ? countEl.textContent : '0') || 0;
    // show immediate feedback
    prev = prev + 1; if (countEl) countEl.textContent = prev;
    btn.classList.add('liked');
    // send to server
    fetch('?action=like', { method: 'POST', body: new URLSearchParams({ postId: postId, csrf_token: csrfToken }), credentials: 'same-origin' }).then(r => r.json()).then(j => {
      if (j && j.ok) {
        if (countEl) countEl.textContent = String(j.likes);
        if (j.liked) btn.classList.add('liked'); else btn.classList.remove('liked');
      } else {
        // rollback on failure
        if (countEl) countEl.textContent = String(Math.max(0, prev - 1)); btn.classList.remove('liked');
      }
    }).catch(() => { if (countEl) countEl.textContent = String(Math.max(0, prev - 1)); btn.classList.remove('liked'); });
  });

  // format timestamps as 'YYYY-MM-DD HH:MM' for all data-ts elements
  function pad2(n) { return String(n).padStart(2, '0'); }
  function fmtTS(iso) { try { const d = new Date(iso); return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()) + ' ' + pad2(d.getHours()) + ':' + pad2(d.getMinutes()); } catch (e) { return ''; } }
  document.querySelectorAll('[data-ts]').forEach(function (el) { const ts = el.getAttribute('data-ts'); const s = fmtTS(ts); if (s) el.textContent = s; });

  // mobile toggles
  const channelsPanel = document.querySelector('.channels');
  const rightPanel = document.querySelector('.right');
  const leftMenu = document.querySelector('.left-menu');
  function toggleChannels() { if (!channelsPanel) return; channelsPanel.classList.toggle('open'); }
  function toggleRight() { if (!rightPanel) return; rightPanel.classList.toggle('open'); }
  function toggleLeft() { if (!leftMenu) return; leftMenu.classList.toggle('open'); leftMenu.setAttribute('aria-hidden', leftMenu.classList.contains('open') ? 'false' : 'true'); }

  // attach to existing menu button only (don't auto-create on guest pages)
  // Use delegation to ensure it works even if DOM updates
  document.addEventListener('click', function (e) {
    if (e.target.closest('.left-menu-toggle')) {
      toggleLeft();
    }
    if (e.target.closest('.dm-toggle')) {
      toggleRight();
    }
  });

  // keyboard accessibility and focus trap for modal and panels
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') {
      if (modal.classList.contains('active')) modal.classList.remove('active');
      if (channelsPanel && channelsPanel.classList.contains('open')) channelsPanel.classList.remove('open');
      if (rightPanel && rightPanel.classList.contains('open')) rightPanel.classList.remove('open');
      if (leftMenu && leftMenu.classList.contains('open')) leftMenu.classList.remove('open');
    }
  });

  // close left menu when clicking outside
  document.addEventListener('click', function (e) {
    if (!leftMenu) return;
    if (leftMenu.classList.contains('open')) {
      if (!e.target.closest('.left-menu') && !e.target.closest('.menu-btn') && !e.target.closest('.left-menu-toggle')) {
        leftMenu.classList.remove('open');
        leftMenu.setAttribute('aria-hidden', 'true');
      }
    }
  });

  // close right DM panel when clicking outside
  document.addEventListener('click', function (e) {
    if (!rightPanel) return;
    if (rightPanel.classList.contains('open')) {
      if (!e.target.closest('.right') && !e.target.closest('.dm-toggle')) {
        rightPanel.classList.remove('open');
      }
    }
  });

  // update bottom nav on resize/orientation change
  window.addEventListener('resize', function () {
    const bn = document.querySelector('.bottom-nav'); if (!bn) return; if (window.innerWidth >= 800) { bn.style.display = 'none'; } else { bn.style.display = 'flex'; }
  });

});
