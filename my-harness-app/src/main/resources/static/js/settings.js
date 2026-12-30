// ── 设置工作台 ─────────────────────────────
function openSettingsPage() {
  if (arguments.length > 0 && typeof arguments[0] === 'string') state.activeSettingsTab = arguments[0];
  state.activeMainTab = 'settings';
  state.activeSettingsTab = state.activeSettingsTab || 'models';
  render();
}

function renderSettingsPage() {
  const page = el('div', { class: 'settings-app' });
  const nav = el('aside', { class: 'settings-nav' });
  const brand = el('div', { class: 'settings-brand' });
  brand.appendChild(icon('brand', 'settings-brand-icon'));
  brand.appendChild(el('div', null, el('span', { class: 'settings-brand-name' }, 'My Harness'),
    el('span', { class: 'settings-brand-caption' }, '设置')));
  nav.appendChild(brand);
  const navGroups = el('div', { class: 'settings-nav-groups' });
  const tabConfigs = [
    { id: 'models', label: '模型配置', desc: '接入、默认模型与 API' },
    { id: 'bots', label: '飞书 Bot', desc: '飞书机器人接入、长连接与流式回复' },
    { id: 'plugins', label: '插件管理', desc: '安装、启停与参数配置' },
    { id: 'extensions', label: '扩展', desc: 'Skills · MCP · CLI' },
    { id: 'security', label: '接入安全', desc: 'API Key 与访问凭据' },
    { id: 'presets', label: '预设', desc: '会话默认行为' },
    { id: 'permissions', label: '权限', desc: '工具审批边界' },
  ];
  for (const item of tabConfigs) {
    const active = state.activeSettingsTab === item.id;
    navGroups.appendChild(el('button', {
      class: 'settings-nav-item' + (active ? ' active' : ''),
      onclick: function() { openSettingsPage(item.id); }
    },
      el('span', { class: 'settings-nav-label' }, item.label),
      el('span', { class: 'settings-nav-desc' }, item.desc)
    ));
  }
  nav.appendChild(navGroups);
  const navFooter = el('div', { class: 'settings-nav-footer' });
  navFooter.appendChild(el('button', { class: 'settings-app-return', onclick: function() { state.activeMainTab = 'chat'; render(); } },
    '← 返回应用'));
  nav.appendChild(navFooter);

  const main = el('main', { class: 'settings-main' });
  const topbar = el('header', { class: 'settings-topbar' });
  const current = tabConfigs.find(function(item) { return item.id === state.activeSettingsTab; }) || tabConfigs[0];
  topbar.appendChild(el('div', null,
    el('h1', { class: 'settings-page-title' }, current.label),
    el('p', { class: 'settings-page-subtitle' }, current.desc)
  ));
  topbar.appendChild(el('div', { class: 'settings-topbar-actions' },
    el('button', { class: 'btn btn-secondary', onclick: function() { state.activeMainTab = 'chat'; render(); } }, '返回应用')
  ));
  main.appendChild(topbar);
  const body = el('section', { class: 'settings-body' });
  switch (state.activeSettingsTab) {
    case 'models': renderModelSettings(body, null); break;
    case 'bots': renderBotSettings(body, null); break;
    case 'plugins': renderPluginSettings(body, null); break;
    case 'extensions': renderExtensionsSettings(body, null); break;
    case 'security': renderSecuritySettings(body, null); break;
    case 'presets': renderPresetSettings(body, null); break;
    case 'permissions': renderPermissionSettings(body, null); break;
  }
  main.appendChild(body);
  page.appendChild(nav);
  page.appendChild(main);
  return page;
}

function renderModelSettings(body, footer) {
  const syncState = { discovered: [], presets: [] };
  const formPanel = el('section', { class: 'settings-panel' });
  formPanel.appendChild(el('div', { class: 'settings-panel-head' },
    el('div', null,
      el('h2', { class: 'settings-panel-title' }, '接入模型'),
      el('p', { class: 'settings-panel-desc' }, '选择渠道模板自动填充协议与地址；支持 OpenAI 兼容、Anthropic、Ollama 协议，可先同步模型再保存。')),
    el('span', { class: 'settings-pill' }, '多协议')
  ));

  const form = el('div', { class: 'settings-form-grid' });

  form.appendChild(wrapInput('displayName', '渠道名称', '例如：公司代理、本地 Ollama'));

  // 渠道模板下拉：选中后自动填充 providerCode / protocol / baseUrl 与推荐模型
  const presetGroup = el('div', { class: 'form-group' });
  presetGroup.appendChild(el('label', { class: 'form-label' }, '渠道模板'));
  const presetSelect = el('select', { class: 'form-input' },
    el('option', { value: '' }, '— 选择渠道模板快捷填充 —'));
  presetGroup.appendChild(presetSelect);
  form.appendChild(presetGroup);

  // Provider 由渠道模板自动填充，不向用户展示；隐藏字段仅作为提交载体
  const providerGroup = wrapInput('providerCode', 'Provider', 'custom');
  providerGroup.style.display = 'none';
  providerGroup.querySelector('input').value = 'custom';
  form.appendChild(providerGroup);
  form.appendChild(wrapInput('baseUrl', 'BaseUrl', 'https://your-openai-compatible-endpoint/v1'));
  form.appendChild(wrapInput('apiKeyRef', 'API Key', 'sk-…'));

  const protocolGroup = el('div', { class: 'form-group' });
  protocolGroup.appendChild(el('label', { class: 'form-label' }, '协议'));
  const protocolSelect = el('select', { class: 'form-input' },
    el('option', { value: 'openai' }, 'OpenAI 兼容'),
    el('option', { value: 'anthropic' }, 'Anthropic Messages'),
    el('option', { value: 'ollama' }, 'Ollama 原生'));
  protocolGroup.appendChild(protocolSelect);
  form.appendChild(protocolGroup);

  const modelGroup = el('div', { class: 'form-group' });
  modelGroup.appendChild(el('label', { class: 'form-label' }, '模型'));
  const modelSelect = el('select', { class: 'form-input' },
    el('option', { value: '' }, '— 请先同步或手动输入 —'));
  const modelInput = el('input', { class: 'form-input', placeholder: '或手动输入模型编码', style: 'display:none;margin-top:8px' });
  modelGroup.appendChild(modelSelect);
  modelGroup.appendChild(modelInput);
  form.appendChild(modelGroup);
  formPanel.appendChild(form);

  // 异步加载渠道模板
  (async function loadPresets() {
    try {
      const presets = await apiRequest(CHANNEL_PRESETS_API);
      syncState.presets = Array.isArray(presets) ? presets : [];
      presetSelect.innerHTML = '';
      presetSelect.appendChild(el('option', { value: '' }, '— 选择渠道模板快捷填充 —'));
      for (const p of syncState.presets) {
        presetSelect.appendChild(el('option', { value: p.id }, p.displayName + '（' + p.protocol + '）'));
      }
    } catch (e) {
      // 模板加载失败不阻塞手动填写
    }
  })();

  presetSelect.onchange = function() {
    const preset = syncState.presets.find(function(p) { return p.id === presetSelect.value; });
    if (!preset) return;
    const displayNameInput = form.querySelector('[data-key="displayName"]');
    if (!displayNameInput.value.trim()) displayNameInput.value = preset.displayName || '';
    form.querySelector('[data-key="providerCode"]').value = preset.id;
    if (preset.baseUrl) form.querySelector('[data-key="baseUrl"]').value = preset.baseUrl;
    protocolSelect.value = preset.protocol || 'openai';
    // 预填推荐模型，便于未同步上游时直接选择
    if (preset.modelSuggestions && preset.modelSuggestions.length) {
      modelSelect.innerHTML = '';
      modelSelect.appendChild(el('option', { value: '' }, '— 推荐模型 —'));
      for (const id of preset.modelSuggestions) {
        modelSelect.appendChild(el('option', { value: id }, id));
      }
    }
    showToast('已填充 ' + preset.displayName + ' 模板，请补全 API Key');
  };

  const actions = el('div', { class: 'settings-panel-actions' });
  const syncBtn = el('button', { class: 'btn btn-secondary', title: '从上游同步可用模型' }, '⟳ 同步模型');
  const toggleInputBtn = el('button', { class: 'btn btn-secondary', title: '切换手动输入' }, '⌨ 手动输入');
  const addBtn = el('button', { class: 'btn btn-primary' }, '添加模型');
  actions.appendChild(syncBtn);
  actions.appendChild(toggleInputBtn);
  actions.appendChild(addBtn);
  formPanel.appendChild(actions);
  body.appendChild(formPanel);

  syncBtn.onclick = async function() {
    const baseUrl = form.querySelector('[data-key="baseUrl"]').value.trim();
    const apiKey = form.querySelector('[data-key="apiKeyRef"]').value.trim();
    const protocol = protocolSelect.value;
    if (!baseUrl) { showToast('请先填写 Base URL'); return; }
    syncBtn.textContent = '同步中…';
    syncBtn.disabled = true;
    try {
      const discovered = await apiRequest(MODEL_DISCOVER_API, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ baseUrl, apiKeyRef: apiKey, protocol })
      });
      syncState.discovered = Array.isArray(discovered) ? discovered : [];
      modelSelect.innerHTML = '';
      if (syncState.discovered.length === 0) {
        modelSelect.appendChild(el('option', { value: '' }, '未发现可用模型'));
      } else {
        for (const id of syncState.discovered) {
          modelSelect.appendChild(el('option', { value: id }, id));
        }
        showToast('发现 ' + syncState.discovered.length + ' 个模型');
      }
    } catch (e) {
      showToast('同步失败（不影响已有模型列表）: ' + e.message);
    } finally {
      syncBtn.textContent = '⟳ 同步';
      syncBtn.disabled = false;
    }
  };

  toggleInputBtn.onclick = function() {
    const hidden = modelInput.style.display === 'none';
    modelInput.style.display = hidden ? 'block' : 'none';
    modelSelect.style.display = hidden ? 'none' : 'block';
    toggleInputBtn.textContent = hidden ? '↓' : '⌨';
  };

  addBtn.onclick = async function() {
    const displayName = form.querySelector('[data-key="displayName"]').value.trim();
    const providerCode = form.querySelector('[data-key="providerCode"]').value.trim();
    const baseUrl = form.querySelector('[data-key="baseUrl"]').value.trim();
    const apiKeyRef = form.querySelector('[data-key="apiKeyRef"]').value.trim();
    const modelCode = modelInput.style.display !== 'none' && modelInput.value.trim()
      ? modelInput.value.trim()
      : modelSelect.value;
    if (!displayName) { showToast('请填写渠道名称'); return; }
    if (!modelCode) { showToast('请选择或输入模型'); return; }
      const data = { displayName, providerCode: providerCode || 'default', modelCode, baseUrl, apiKeyRef, protocol: protocolSelect.value, enabled: true };
      addBtn.textContent = '添加中…';
      addBtn.disabled = true;
      try {
        await apiRequest(SETTINGS_API, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(data)
        });
        await refreshModelSettingsUI();
        showToast('模型添加成功');
        addBtn.textContent = '添加模型';
        addBtn.disabled = false;
      } catch (e) {
      showToast('添加失败: ' + e.message);
      addBtn.textContent = '添加模型';
      addBtn.disabled = false;
    }
  };

  const listHeader = el('div', { class: 'settings-list-header' });
  listHeader.appendChild(el('div', null,
    el('h2', { class: 'settings-panel-title' }, '已配置模型'),
    el('p', { class: 'settings-panel-desc' }, '配置一个或多个模型渠道，点「使用」切换全局当前渠道。')));
  listHeader.appendChild(el('span', { class: 'settings-count' }, String(state.modelSettings.length)));
  body.appendChild(listHeader);

  const modelGrid = el('div', { class: 'settings-cards' });
  for (const ms of state.modelSettings) {
    modelGrid.appendChild(renderEditableModelCard(ms, syncState));
  }
  if (!state.modelSettings.length) modelGrid.appendChild(el('div', { class: 'empty' }, '还没有模型配置'));
  body.appendChild(modelGrid);
}

function renderEditableModelCard(ms, syncState) {
  const card = el('div', { class: 'model-card' + (ms.enabled === false ? ' model-card-disabled' : '') });

  const top = el('div', { class: 'settings-card-top' });
  const info = el('div', { class: 'settings-card-info' });
  info.appendChild(el('div', { class: 'settings-card-title' }, ms.displayName || ms.channelCode || '默认渠道'));
  info.appendChild(el('div', { class: 'settings-card-sub' }, '模型 · ' + (ms.modelCode || ms.providerCode)));
  top.appendChild(info);
  const badges = el('div', { style: 'display:flex;gap:6px;align-items:center' });
  if (ms.active === true) {
    badges.appendChild(el('span', { class: 'model-badge-tag' }, '使用中'));
  }
  badges.appendChild(el('span', { class: 'model-badge-tag' + (ms.enabled === false ? ' disabled' : '') },
    ms.enabled === false ? '已停用' : '启用中'));
  top.appendChild(badges);

  const actions = el('div', { class: 'settings-card-actions' });
  if (ms.active !== true) {
    const activateBtn = el('button', { class: 'btn btn-primary btn-sm' }, '使用');
    activateBtn.onclick = async function() {
      try {
        await apiRequest(SETTINGS_API + '/active', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ channelCode: ms.channelCode })
        });
        state.currentChannel = ms.channelCode;
        localStorage.setItem('currentChannel', ms.channelCode);
        await refreshModelSettingsUI();
        showToast('已切换为当前模型渠道');
      } catch (e) { showToast('切换失败: ' + e.message); }
    };
    actions.appendChild(activateBtn);
  }
  const toggleBtn = iconBtn(ms.enabled !== false ? '⏸' : '▶', ms.enabled !== false ? '禁用' : '启用', async function() {
    try {
      await apiRequest(SETTINGS_API, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          channelCode: ms.channelCode,
          displayName: ms.displayName,
          providerCode: ms.providerCode,
          modelCode: ms.modelCode,
          baseUrl: ms.baseUrl,
          apiKeyRef: ms.apiKeyRef,
          protocol: ms.protocol || 'openai',
          enabled: ms.enabled === false
        })
      });
      await refreshModelSettingsUI();
      showToast(ms.enabled !== false ? '已禁用' : '已启用');
    } catch (e) { showToast('操作失败: ' + e.message); }
  });
  const editBtn = el('button', { class: 'btn btn-secondary btn-sm' }, '编辑');
  editBtn.onclick = function() { toggleEdit(card); };
  const deleteBtn = el('button', { class: 'btn btn-secondary btn-sm' }, '删除');
  deleteBtn.onclick = async function() {
    try {
      await apiRequest(
        SETTINGS_API + '/' + encodeURIComponent(ms.channelCode || 'default'),
        { method: 'DELETE' });
      await refreshModelSettingsUI();
      showToast('已删除');
    } catch (e) { showToast('删除失败: ' + e.message); }
  };
  actions.appendChild(toggleBtn);
  actions.appendChild(editBtn);
  actions.appendChild(deleteBtn);
  const meta = el('div', { class: 'settings-card-meta' });
  meta.appendChild(el('div', null, el('span', { class: 'settings-meta-label' }, '协议'),
    el('span', { class: 'settings-meta-value' }, ms.protocol || 'openai')));
  meta.appendChild(el('div', null, el('span', { class: 'settings-meta-label' }, 'Base URL'),
    el('span', { class: 'settings-meta-value' }, ms.baseUrl || '—')));
  meta.appendChild(el('div', null, el('span', { class: 'settings-meta-label' }, 'API Key'),
    el('span', { class: 'settings-meta-value' }, ms.apiKeyRef ? '已配置' : '未配置')));
  card.appendChild(top);
  card.appendChild(meta);
  card.appendChild(actions);

  const editForm = el('div', { class: 'model-edit-form', style: 'display:none' });
  const editGrid = el('div', { class: 'settings-form-grid' });
  editGrid.appendChild(wrapEditInput('displayName', '渠道名称', ms.displayName || ms.channelCode || ''));
  editGrid.appendChild(wrapEditInput('modelCode', '模型', ms.modelCode || ''));
  editGrid.appendChild(wrapEditInput('baseUrl', 'BaseUrl', ms.baseUrl || ''));
  editGrid.appendChild(wrapEditInput('apiKeyRef', 'API Key', ms.apiKeyRef || ''));
  editForm.appendChild(editGrid);

  const saveBtn = el('button', { class: 'btn btn-primary', style: 'margin-top:12px' }, '保存修改');
  saveBtn.onclick = async function() {
    const inputs = editForm.querySelectorAll('input[data-key]');
    const updated = {};
    inputs.forEach(function(i) { updated[i.dataset.key] = i.value.trim(); });
    if (!updated.modelCode) { showToast('模型不能为空'); return; }
    saveBtn.textContent = '保存中…';
    saveBtn.disabled = true;
    try {
      await apiRequest(SETTINGS_API, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          channelCode: ms.channelCode,
          displayName: updated.displayName || ms.displayName || ms.channelCode,
          providerCode: updated.providerCode || ms.providerCode,
          modelCode: updated.modelCode,
          baseUrl: updated.baseUrl || ms.baseUrl,
          apiKeyRef: updated.apiKeyRef || ms.apiKeyRef,
          protocol: ms.protocol || 'openai',
          enabled: ms.enabled !== false
        })
      });
      await refreshModelSettingsUI();
      showToast('保存成功');
    } catch (e) {
      showToast('保存失败: ' + e.message);
      saveBtn.textContent = '保存修改';
      saveBtn.disabled = false;
    }
  };
  const editActions = el('div', { class: 'settings-panel-actions' });
  editActions.appendChild(saveBtn);
  editForm.appendChild(editActions);
  card.appendChild(editForm);

  return card;
}

function toggleEdit(card) {
  const editForm = card.querySelector('.model-edit-form');
  const isOpen = editForm.style.display !== 'none';
  editForm.style.display = isOpen ? 'none' : 'block';
  card.classList.toggle('model-card-editing', !isOpen);
}

function wrapEditInput(key, label, value) {
  const group = el('div', { class: 'form-group' });
  group.appendChild(el('label', { class: 'form-label' }, label));
  group.appendChild(el('input', { class: 'form-input form-input-sm', 'data-key': key, value: value }));
  return group;
}

function wrapInput(key, label, placeholder) {
  const group = el('div', { class: 'form-group' });
  group.appendChild(el('label', { class: 'form-label' }, label));
  group.appendChild(el('input', { class: 'form-input', 'data-key': key, placeholder: placeholder }));
  return group;
}

// ── 接入安全（API Key）─────────────────────
function renderSecuritySettings(body, footer) {
  const panel = el('section', { class: 'settings-panel' });
  panel.appendChild(el('div', { class: 'settings-panel-head' },
    el('div', null,
      el('h2', { class: 'settings-panel-title' }, 'API Key'),
      el('p', { class: 'settings-panel-desc' },
        '服务端通过 harness.auth.api-keys 配置访问密钥时，所有接口都需要携带 X-API-Key 请求头。'
        + '桌面端由启动器自动注入，网页版请在下方填写与服务端一致的 Key（仅保存在本机浏览器 localStorage）。'))
  ));

  const group = el('div', { class: 'form-group' });
  group.appendChild(el('label', { class: 'form-label' }, 'X-API-Key'));
  const input = el('input', {
    class: 'form-input',
    type: 'password',
    placeholder: '与服务端 harness.auth.api-keys 一致的密钥',
    value: getApiKey(),
    autocomplete: 'off'
  });
  group.appendChild(input);
  panel.appendChild(group);

  const status = el('p', { class: 'settings-panel-desc' }, '');

  const actions = el('div', { class: 'settings-panel-actions' });
  actions.appendChild(el('button', {
    class: 'btn btn-secondary',
    onclick: function() {
      input.value = '';
      localStorage.removeItem('webApiKey');
      status.textContent = '已清除本机保存的 API Key。';
      showToast('API Key 已清除');
    }
  }, '清除'));
  actions.appendChild(el('button', {
    class: 'btn btn-primary',
    onclick: async function() {
      const key = input.value.trim();
      if (!key) {
        showToast('请输入 API Key');
        return;
      }
      localStorage.setItem('webApiKey', key);
      status.textContent = '已保存，正在验证…';
      try {
        await apiRequest(MODEL_CATALOG_API);
        status.textContent = '✓ API Key 有效，接口连通正常。';
        showToast('API Key 验证通过');
      } catch (e) {
        status.textContent = '✗ 验证失败：' + e.message;
      }
    }
  }, '保存并验证'));
  panel.appendChild(actions);
  panel.appendChild(status);

  const tip = el('section', { class: 'settings-panel' });
  tip.appendChild(el('div', { class: 'settings-panel-head' },
    el('div', null,
      el('h2', { class: 'settings-panel-title' }, '说明'),
      el('p', { class: 'settings-panel-desc' },
        '服务端未配置密钥（本地开发模式）时，本页留空即可，所有接口直接放行。'
        + '若出现 401「Invalid or missing API key」，说明服务端已启用鉴权，请在此填写对应 Key。'))
  ));
  body.appendChild(panel);
  body.appendChild(tip);
}

// ── 扩展设置（Skills / MCP / CLI，对齐桌面端 ExtensionsSettings） ─────────
function refreshExtensionsTab() {
  const bodyEl = document.querySelector('.settings-body');
  if (!bodyEl) return;
  bodyEl.innerHTML = '';
  renderExtensionsSettings(bodyEl, null);
}

async function loadExtensionData() {
  const cwdParam = state.currentWorkspace ? '?cwd=' + encodeURIComponent(state.currentWorkspace) : '';
  const [skills, servers, cli] = await Promise.all([
    apiRequest(EXT_API + '/skills' + cwdParam).catch(function() { return []; }),
    apiRequest(EXT_API + '/mcp/servers').catch(function() { return []; }),
    apiRequest(EXT_API + '/cli').catch(function() { return null; }),
  ]);
  state.extensionSkills = Array.isArray(skills) ? skills : [];
  state.extensionMcpServers = Array.isArray(servers) ? servers : [];
  state.extensionCliConfig = cli || null;
  state.extensionLoaded = true;
}

function renderExtensionsSettings(body, footer) {
  const container = el('div', null, el('div', { class: 'artifact-modal-loading' }, '加载扩展数据…'));
  body.appendChild(container);
  loadExtensionData().then(function() {
    container.innerHTML = '';
    container.appendChild(renderSkillsPanel());
    container.appendChild(renderMcpPanel());
    container.appendChild(renderCliPanel());
  }).catch(function(e) {
    container.innerHTML = '';
    container.appendChild(el('div', { class: 'settings-panel' },
      el('div', { class: 'settings-panel-head' },
        el('div', null,
          el('h2', { class: 'settings-panel-title' }, '扩展'),
          el('p', { class: 'settings-panel-desc' }, '加载失败：' + (e.message || e))))));
      });
}

// ── Skills ────────────────────────────────
function renderSkillsPanel() {
  const panel = el('section', { class: 'settings-panel' });
  panel.appendChild(el('div', { class: 'settings-panel-head' },
    el('div', null,
      el('h2', { class: 'settings-panel-title' }, 'Skills 技能'),
      el('p', { class: 'settings-panel-desc' },
        '从 Git 仓库或 zip 压缩包安装技能包（需含 SKILL.md）。启停即时生效，停用后不会进入技能目录。')),
    el('span', { class: 'settings-pill' }, String(state.extensionSkills.length) + ' 个')
  ));

  const list = el('div', { class: 'extension-list' });
  if (state.extensionSkills.length === 0) {
    list.appendChild(el('div', { class: 'extension-empty' }, '暂无技能，可从下方安装'));
  }
  for (const skill of state.extensionSkills) {
    const row = el('div', { class: 'extension-row' });
    row.appendChild(el('div', { class: 'extension-row-main' },
      el('div', { class: 'extension-row-name' },
        el('span', null, skill.name || '(未命名)'),
        skill.source ? el('span', { class: 'extension-badge' }, skill.source) : null,
        skill.enabled ? null : el('span', { class: 'extension-badge off' }, '已停用')),
      el('div', { class: 'extension-row-desc' }, skill.description || skill.path || '')));
    const actions = el('div', { class: 'extension-row-actions' });
    actions.appendChild(el('button', {
      class: 'btn btn-secondary btn-sm',
      onclick: async function() {
        try {
          await apiRequest(EXT_API + '/skills/' + encodeURIComponent(skill.name) + '/enabled', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ enabled: !skill.enabled }),
          });
          showToast(skill.enabled ? '已停用 ' + skill.name : '已启用 ' + skill.name);
          refreshExtensionsTab();
        } catch (e) { showToast('操作失败：' + e.message); }
      }
    }, skill.enabled ? '停用' : '启用'));
    if (skill.removable) {
      actions.appendChild(el('button', {
        class: 'btn btn-secondary btn-sm danger',
        onclick: async function() {
          if (!window.confirm('确认删除技能 ' + skill.name + '？')) return;
          try {
            const cwdParam = state.currentWorkspace ? '?cwd=' + encodeURIComponent(state.currentWorkspace) : '';
            await apiRequest(EXT_API + '/skills/' + encodeURIComponent(skill.name) + cwdParam, { method: 'DELETE' });
            showToast('已删除 ' + skill.name);
            renderExtensionsSettings(document.querySelector('.settings-body'), null);
          } catch (e) { showToast('删除失败：' + e.message); }
        }
      }, '删除'));
    }
    row.appendChild(actions);
    list.appendChild(row);
  }
  panel.appendChild(list);

  // 安装表单
  const install = el('div', { class: 'extension-install' });
  const gitInput = el('input', { class: 'form-input', placeholder: 'Git 仓库地址，例如 https://github.com/user/skill-repo.git' });
  const nameInput = el('input', { class: 'form-input', placeholder: '安装名（可选）', style: 'max-width:180px' });
  install.appendChild(el('div', { class: 'extension-install-row' },
    gitInput, nameInput,
    el('button', {
      class: 'btn btn-primary',
      onclick: async function() {
        const gitUrl = gitInput.value.trim();
        if (!gitUrl) { showToast('请输入 Git 仓库地址'); return; }
        showToast('正在安装…');
        try {
          const r = await apiRequest(EXT_API + '/skills/install', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ gitUrl: gitUrl, name: nameInput.value.trim() || null }),
          });
          showToast(r && r.success ? '安装成功：' + r.name : '安装失败：' + (r && r.message));
          renderExtensionsSettings(document.querySelector('.settings-body'), null);
        } catch (e) { showToast('安装失败：' + e.message); }
      }
    }, '从 Git 安装')));
  const zipInput = el('input', { type: 'file', accept: '.zip', style: 'display:none', onchange: async function() {
    const file = zipInput.files && zipInput.files[0];
    if (!file) return;
    showToast('正在上传安装…');
    try {
      const fd = new FormData();
      fd.append('file', file);
      if (nameInput.value.trim()) fd.append('name', nameInput.value.trim());
      const apiKey = getApiKey();
      const headers = apiKey ? { 'X-API-Key': apiKey } : {};
      const resp = await fetch(EXT_API + '/skills/upload', { method: 'POST', headers: headers, body: fd });
      const payload = await resp.json().catch(function() { return null; });
      const ok = resp.ok && payload && payload.code === '00000';
      if (!ok) throw new Error((payload && payload.info) || ('HTTP ' + resp.status));
      const r = payload.data;
      showToast(r && r.success ? '安装成功：' + r.name : '安装失败：' + (r && r.message));
      renderExtensionsSettings(document.querySelector('.settings-body'), null);
    } catch (e) { showToast('安装失败：' + e.message); }
  } });
  install.appendChild(el('div', { class: 'extension-install-row' },
    el('button', { class: 'btn btn-secondary', onclick: function() { zipInput.click(); } }, '上传 zip 安装'),
    zipInput));
  panel.appendChild(install);
  return panel;
}

// ── MCP ───────────────────────────────────
function renderMcpPanel() {
  const panel = el('section', { class: 'settings-panel' });
  panel.appendChild(el('div', { class: 'settings-panel-head' },
    el('div', null,
      el('h2', { class: 'settings-panel-title' }, 'MCP 服务器'),
      el('p', { class: 'settings-panel-desc' }, '新增 / 更新即时重连并注册工具；测试会临时连接并列出工具，不落盘。')),
    el('span', { class: 'settings-pill' }, String(state.extensionMcpServers.length) + ' 个')
  ));

  const list = el('div', { class: 'extension-list' });
  if (state.extensionMcpServers.length === 0) {
    list.appendChild(el('div', { class: 'extension-empty' }, '暂无 MCP 服务器配置'));
  }
  for (const server of state.extensionMcpServers) {
    const row = el('div', { class: 'extension-row' });
    const summary = server.transport === 'stdio'
      ? (server.command || '') + ' ' + ((server.args || []).join(' '))
      : (server.url || '');
    row.appendChild(el('div', { class: 'extension-row-main' },
      el('div', { class: 'extension-row-name' },
        el('span', null, server.name || '(未命名)'),
        server.transport ? el('span', { class: 'extension-badge' }, server.transport) : null,
        server.presetSource ? el('span', { class: 'extension-badge' }, '预置') : null),
      el('div', { class: 'extension-row-desc' }, summary || ' ')));
    const actions = el('div', { class: 'extension-row-actions' });
    if (!server.presetSource) {
      actions.appendChild(el('button', {
        class: 'btn btn-secondary btn-sm danger',
        onclick: async function() {
          if (!window.confirm('确认移除 MCP 服务器 ' + server.name + '？')) return;
          try {
            await apiRequest(EXT_API + '/mcp/servers/' + encodeURIComponent(server.name), { method: 'DELETE' });
            showToast('已移除 ' + server.name);
            renderExtensionsSettings(document.querySelector('.settings-body'), null);
          } catch (e) { showToast('移除失败：' + e.message); }
        }
      }, '移除'));
    }
    row.appendChild(actions);
    list.appendChild(row);
  }
  panel.appendChild(list);

  // 新增表单
  const form = el('div', { class: 'extension-install' });
  const grid = el('div', { class: 'extension-mcp-grid' });
  const nameIn = el('input', { class: 'form-input', placeholder: '名称，如 weather' });
  const transportIn = el('select', { class: 'form-input' },
    el('option', { value: 'stdio' }, 'stdio'),
    el('option', { value: 'sse' }, 'sse'));
  const commandIn = el('input', { class: 'form-input', placeholder: 'stdio 命令，如 npx' });
  const argsIn = el('input', { class: 'form-input', placeholder: '命令参数（空格分隔），如 -y @modelcontextprotocol/server-weather' });
  const urlIn = el('input', { class: 'form-input', placeholder: 'sse 地址，如 http://host:port/sse' });
  grid.appendChild(wrapField('名称', nameIn));
  grid.appendChild(wrapField('传输', transportIn));
  grid.appendChild(wrapField('命令', commandIn));
  grid.appendChild(wrapField('参数', argsIn));
  grid.appendChild(wrapField('URL', urlIn));
  form.appendChild(grid);

  function buildServer() {
    const transport = transportIn.value;
    return {
      name: nameIn.value.trim(),
      transport: transport,
      command: transport === 'stdio' ? commandIn.value.trim() : '',
      args: transport === 'stdio' ? argsIn.value.trim().split(/\s+/).filter(Boolean) : [],
      url: transport === 'sse' ? urlIn.value.trim() : '',
    };
  }
  form.appendChild(el('div', { class: 'extension-install-row' },
    el('button', {
      class: 'btn btn-secondary',
      onclick: async function() {
        const server = buildServer();
        if (!server.name) { showToast('请输入名称'); return; }
        try {
          const r = await apiRequest(EXT_API + '/mcp/servers/test', {
            method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(server),
          });
          showToast(r && r.success
            ? '连接成功：' + (r.toolCount || 0) + ' 个工具' + (r.tools && r.tools.length ? '（' + r.tools.slice(0, 5).join(', ') + '…）' : '')
            : '连接失败：' + (r && r.message));
        } catch (e) { showToast('测试失败：' + e.message); }
      }
    }, '测试连接'),
    el('button', {
      class: 'btn btn-primary',
      onclick: async function() {
        const server = buildServer();
        if (!server.name) { showToast('请输入名称'); return; }
        try {
          const r = await apiRequest(EXT_API + '/mcp/servers', {
            method: 'PUT', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(server),
          });
          showToast(r && r.success ? '已保存并应用：' + (r.toolCount || 0) + ' 个工具' : '失败：' + (r && r.message));
          renderExtensionsSettings(document.querySelector('.settings-body'), null);
        } catch (e) { showToast('保存失败：' + e.message); }
      }
    }, '保存并应用')));
  panel.appendChild(form);
  return panel;
}

// ── CLI ───────────────────────────────────
function renderCliPanel() {
  const panel = el('section', { class: 'settings-panel' });
  panel.appendChild(el('div', { class: 'settings-panel-head' },
    el('div', null,
      el('h2', { class: 'settings-panel-title' }, 'CLI 子智能体'),
      el('p', { class: 'settings-panel-desc' }, '配置 ACP / Codex / Claude 等外部 CLI 命令，保存后热替换子智能体 provider。')),
  ));
  const cfg = state.extensionCliConfig || {};
  const grid = el('div', { class: 'extension-mcp-grid' });
  const mk = function(key, label, placeholder) {
    const input = el('input', { class: 'form-input', placeholder: placeholder, value: cfg[key] || '' });
    grid.appendChild(wrapField(label, input));
    return input;
  };
  const acpIn = mk('acpCommand', 'ACP 命令', '例如：acp-cli --stdio');
  const acpSubIn = mk('acpSubagentCommand', 'ACP 子代理命令', '例如：acp-cli --subagent');
  const codexIn = mk('codexCommand', 'Codex 命令', '例如：codex');
  const claudeIn = mk('claudeCommand', 'Claude 命令', '例如：claude');
  panel.appendChild(grid);
  if (cfg.effectiveNotice) {
    panel.appendChild(el('p', { class: 'settings-panel-desc' }, cfg.effectiveNotice));
  }
  panel.appendChild(el('div', { class: 'extension-install-row' },
    el('button', {
      class: 'btn btn-primary',
      onclick: async function() {
        try {
          const saved = await apiRequest(EXT_API + '/cli', {
            method: 'PUT', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              acpCommand: acpIn.value.trim(),
              acpSubagentCommand: acpSubIn.value.trim(),
              codexCommand: codexIn.value.trim(),
              claudeCommand: claudeIn.value.trim(),
            }),
          });
          state.extensionCliConfig = saved;
          showToast('CLI 配置已保存并生效');
        } catch (e) { showToast('保存失败：' + e.message); }
      }
    }, '保存')));
  return panel;
}

function wrapField(label, input) {
  const group = el('div', { class: 'form-group' });
  group.appendChild(el('label', { class: 'form-label' }, label));
  group.appendChild(input);
  return group;
}

// ── 插件管理 ───────────────────────────────
function renderPluginSettings(body, footer) {
  const query = (state.pluginSearch || '').trim().toLowerCase();
  const all = (state.plugins || []).filter(function(plugin) {
    return plugin.status !== 'UNINSTALLED';
  });
  const list = query ? all.filter(function(plugin) {
    return [plugin.pluginId, plugin.displayName, plugin.runtimeType, plugin.status]
      .some(function(value) { return String(value || '').toLowerCase().includes(query); });
  }) : all;

  const summary = el('div', { class: 'settings-metrics' });
  const metrics = [
    ['已安装', list.length],
    ['运行中', list.filter(function(plugin) { return plugin.status === 'ACTIVE'; }).length],
    ['已停用', list.filter(function(plugin) { return plugin.status === 'DISABLED'; }).length],
    ['失败', list.filter(function(plugin) { return plugin.status === 'FAILED'; }).length],
  ];
  for (const [label, value] of metrics) {
    summary.appendChild(el('div', { class: 'settings-metric' },
      el('span', { class: 'settings-metric-label' }, label),
      el('span', { class: 'settings-metric-value' }, String(value))
    ));
  }
  body.appendChild(summary);

  renderPluginInstall(body);

  const listPanel = el('section', { class: 'settings-panel' });
  const header = el('div', { class: 'settings-list-header' });
  header.appendChild(el('div', null,
    el('h2', { class: 'settings-panel-title' }, '已安装插件'),
    el('p', { class: 'settings-panel-desc' }, '点击“配置”维护键值参数。')));
  header.appendChild(el('span', { class: 'settings-count' }, String(list.length)));
  const search = el('input', {
    class: 'settings-search',
    placeholder: '搜索插件名称、ID 或状态',
    value: state.pluginSearch || ''
  });
  search.oninput = function() { state.pluginSearch = search.value; };
  search.onchange = render;
  header.appendChild(search);
  listPanel.appendChild(header);
  if (list.length === 0) {
    listPanel.appendChild(el('div', { class: 'empty' }, query ? '没有匹配的插件' : '暂无插件'));
  }
  const pluginGrid = el('div', { class: 'settings-cards' });
  for (const plugin of list) {
    pluginGrid.appendChild(renderPluginCard(plugin));
  }
  listPanel.appendChild(pluginGrid);
  body.appendChild(listPanel);
  const selected = list.find(function(plugin) { return plugin.pluginId === state.selectedPluginId; });
  if (selected) body.appendChild(renderPluginConfigEditor(selected));
}

function renderPluginInstall(body) {
  const panel = el('section', { class: 'settings-panel' });
  panel.appendChild(el('div', { class: 'settings-panel-head' },
    el('div', null,
      el('h2', { class: 'settings-panel-title' }, '安装插件'),
      el('p', { class: 'settings-panel-desc' }, '选择本地 JAR，确认后即可直接安装并启用。')),
    el('span', { class: 'settings-pill' }, 'Auto Analyze')
  ));

  const modeTabs = el('div', { class: 'settings-mode-tabs' });
  const modes = [
    { id: 'jar', label: '选择 JAR' },
    { id: 'maven', label: 'POM 配置' },
  ];
  modes.forEach(function(mode) {
    modeTabs.appendChild(el('button', {
      class: 'settings-mode-tab' + ((state.pluginInstallMode || 'jar') === mode.id ? ' active' : ''),
      onclick: function() { state.pluginInstallMode = mode.id; render(); }
    }, mode.label));
  });
  panel.appendChild(modeTabs);

  const mode = state.pluginInstallMode || 'jar';
  if (mode === 'jar') {
    const drop = el('label', { class: 'settings-drop' });
    const input = el('input', { type: 'file', accept: '.jar', style: 'display:none' });
    const dropText = el('div', { class: 'settings-drop-text' },
      el('strong', null, '点击选择 JAR 包'),
      el('span', null, '系统会读取 META-INF/plugin.yaml，识别后直接使用'));
    drop.appendChild(input);
    drop.appendChild(dropText);
    panel.appendChild(drop);
    input.onchange = async function() {
      const file = input.files && input.files[0];
      if (!file) return;
      state.pluginCandidate = null;
      state.pluginAnalyzeMessage = '分析中…';
      render();
      try {
        const response = await fetch(PLUGIN_API + '/analyze-jar', { method: 'POST', body: (() => { const form = new FormData(); form.append('file', file); return form; })() });
        const payload = await response.json();
        if (!response.ok || payload.code !== '00000') throw new Error(payload.info || ('HTTP ' + response.status));
        state.pluginCandidate = payload.data;
        state.pluginAnalyzeMessage = null;
      } catch (e) {
        state.pluginCandidate = null;
        state.pluginAnalyzeMessage = e.message;
      }
      render();
    };
  } else {
    const textarea = el('textarea', {
      class: 'settings-textarea',
      placeholder: '<dependency>\n  <groupId>com.example</groupId>\n  <artifactId>example-plugin</artifactId>\n  <version>1.0.0</version>\n</dependency>'
    });
    textarea.value = state.pluginPomXml || '';
    textarea.oninput = function() { state.pluginPomXml = textarea.value; };
    panel.appendChild(textarea);
    const actions = el('div', { class: 'settings-panel-actions' });
    const analyzeBtn = el('button', { class: 'btn btn-secondary' }, '分析 POM');
    analyzeBtn.onclick = async function() {
      analyzeBtn.textContent = '分析中…';
      analyzeBtn.disabled = true;
      try {
        const data = await apiRequest(PLUGIN_API + '/analyze-maven', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ pomXml: textarea.value })
        });
        state.pluginCandidates = Array.isArray(data) ? data : [];
        const valid = state.pluginCandidates.find(function(candidate) { return candidate.valid; });
        state.pluginCandidate = valid || null;
      } catch (e) {
        showToast('POM 分析失败: ' + e.message);
      } finally {
        analyzeBtn.textContent = '分析 POM';
        analyzeBtn.disabled = false;
        render();
      }
    };
    actions.appendChild(analyzeBtn);
    panel.appendChild(actions);
  }

  const selectedCandidate = state.pluginCandidate;
  const candidates = state.pluginCandidates || [];
  if (candidates.length > 1) {
    const candidateList = el('div', { class: 'settings-candidate-list' });
    candidates.forEach(function(candidate, index) {
      candidateList.appendChild(renderCandidateCard(candidate, function() {
        state.pluginCandidate = candidate.valid ? candidate : null;
        state.selectedCandidateIndex = index;
        render();
      }));
    });
    panel.appendChild(candidateList);
  } else if (selectedCandidate || state.pluginAnalyzeMessage) {
    panel.appendChild(renderCandidateCard(selectedCandidate, null, state.pluginAnalyzeMessage));
  }

  if (selectedCandidate && selectedCandidate.valid) {
    const installActions = el('div', { class: 'settings-panel-actions' });
    const installBtn = el('button', { class: 'btn btn-primary' }, '安装并启用');
    installBtn.onclick = async function() {
      installBtn.textContent = '安装中…';
      installBtn.disabled = true;
      try {
        await apiRequest(PLUGIN_API + '/install', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            pluginId: selectedCandidate.pluginId,
            displayName: selectedCandidate.displayName,
            pluginVersion: selectedCandidate.pluginVersion,
            runtimeType: selectedCandidate.runtimeType,
            sourcePath: selectedCandidate.sourcePath,
            entrypoint: selectedCandidate.entrypoint
          })
        });
        await apiRequest(PLUGIN_API + '/activate', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ pluginId: selectedCandidate.pluginId })
        });
        state.installedPluginId = selectedCandidate.pluginId;
        state.pluginCandidate = null;
        state.pluginCandidates = [];
        await loadPlugins();
        render();
        showToast('插件已安装并启用');
      } catch (e) {
        showToast('安装失败: ' + e.message);
      } finally {
        installBtn.textContent = '安装并启用';
        installBtn.disabled = false;
      }
    };
    installActions.appendChild(installBtn);
    panel.appendChild(installActions);
  }

  body.appendChild(panel);
  body.appendChild(renderPluginUsageGuide(state.installedPluginId));
}

function renderCandidateCard(candidate, onClick, message) {
  const valid = Boolean(candidate && candidate.valid);
  const card = el('div', { class: 'candidate-card' + (valid ? ' valid' : ' invalid') + (onClick ? ' clickable' : '') });
  if (onClick) card.onclick = onClick;
  card.appendChild(el('div', { class: 'candidate-head' },
    el('div', null,
      el('div', { class: 'candidate-title' }, candidate ? (candidate.displayName || candidate.artifactId || '未识别') : '自动识别'),
      el('div', { class: 'candidate-sub' }, candidate ? [candidate.pluginId, candidate.pluginVersion, candidate.sourcePath].filter(Boolean).join(' · ') : '—')
    ),
    el('span', { class: 'candidate-tag ' + (valid ? 'ok' : 'bad') }, valid ? '插件' : '无效')
  ));
  if (candidate && valid) {
    card.appendChild(el('div', { class: 'candidate-meta' },
      el('div', null, el('span', { class: 'candidate-label' }, '入口'),
        el('span', null, candidate.entrypoint || 'Java SPI 自动发现')),
      el('div', null, el('span', { class: 'candidate-label' }, '作者'),
        el('span', null, candidate.author || '—')),
      el('div', null, el('span', { class: 'candidate-label' }, '说明'),
        el('span', null, candidate.description || '—'))
    ));
  } else {
    card.appendChild(el('div', { class: 'candidate-message' }, message || (candidate && candidate.message) || '请选择有效的插件文件'));
  }
  return card;
}

function renderPluginUsageGuide(installedPluginId) {
  const panel = el('section', { class: 'settings-panel usage-panel' });
  panel.appendChild(el('div', { class: 'settings-panel-head' },
    el('div', null,
      el('h2', { class: 'settings-panel-title' }, '安装后如何使用'),
      el('p', { class: 'settings-panel-desc' }, '插件会作为 Agent 工具自动注册，无需手动编写调用代码。'))
  ));
  const lines = installedPluginId
    ? [
        '插件 ' + installedPluginId + ' 已激活。',
        '工具注册名格式：plugin__' + installedPluginId + '__<toolName>。',
        '在对话中直接描述目标，例如“查一下北京天气”，Agent 会自动选择插件工具。',
        '需要运行参数时，回到插件卡片点“配置”。',
      ]
    : [
        '插件激活后，能力说明会进入 Agent 系统提示词。',
        '每个工具注册为 plugin__<插件ID>__<toolName>。',
        '对话中直接描述目标即可；Agent 会自动选择匹配工具。',
        '插件参数通过卡片上的“配置”维护。',
      ];
  panel.appendChild(el('ul', { class: 'usage-list' }, lines.map(function(line) { return el('li', null, line); })));
  return panel;
}

function renderPluginCard(p) {
  const card = el('div', { class: 'plugin-card settings-plugin-card' + (p.pluginId === state.selectedPluginId ? ' selected' : '') });
  const top = el('div', { class: 'settings-card-top' });
  const info = el('div', { class: 'settings-card-info' });
  info.appendChild(el('div', { class: 'settings-card-title' }, p.displayName || p.pluginId));
  const subParts = [p.pluginId, p.pluginVersion && ('v' + p.pluginVersion)].filter(Boolean);
  info.appendChild(el('div', { class: 'settings-card-sub' }, subParts.join(' · ') || ' '));
  top.appendChild(info);
  top.appendChild(el('div', { class: 'settings-card-badges' },
    el('span', { class: 'plugin-status-tag ' + pluginStatusClass(p.status) }, pluginStatusLabel(p.status)),
    el('span', { class: 'plugin-runtime-tag' }, p.runtimeType || '—')
  ));

  const actions = el('div', { class: 'settings-card-actions' });
  const configBtn = el('button', { class: 'btn btn-secondary btn-sm' }, '配置');
  configBtn.onclick = function(event) { event.stopPropagation(); selectPlugin(p.pluginId); };
  actions.appendChild(configBtn);
  if (p.status === 'ACTIVE' || p.status === 'REGISTERED') {
    const disableBtn = el('button', { class: 'btn btn-secondary btn-sm' }, '停用');
    disableBtn.onclick = async function(event) {
      event.stopPropagation();
      try {
        await apiRequest(PLUGIN_API + '/' + p.pluginId + '/disable', { method: 'POST' });
        await loadPlugins(); render(); showToast('已停用');
      } catch (e) { showToast('操作失败: ' + e.message); }
    };
    actions.appendChild(disableBtn);
  } else if (p.status === 'DISABLED' || p.status === 'FAILED') {
    const enableBtn = el('button', { class: 'btn btn-secondary btn-sm' }, '启用');
    enableBtn.onclick = async function(event) {
      event.stopPropagation();
      try {
        await apiRequest(PLUGIN_API + '/activate', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ pluginId: p.pluginId })
        });
        await loadPlugins(); render(); showToast('已启用');
      } catch (e) { showToast('操作失败: ' + e.message); }
    };
    actions.appendChild(enableBtn);
  }
  const uninstallBtn = el('button', { class: 'btn btn-danger btn-sm' }, '卸载');
  uninstallBtn.onclick = async function(event) {
    event.stopPropagation();
    try {
      await apiRequest(PLUGIN_API + '/' + p.pluginId + '/uninstall', { method: 'POST' });
      if (state.selectedPluginId === p.pluginId) state.selectedPluginId = null;
      await loadPlugins(); render(); showToast('已卸载');
    } catch (e) { showToast('卸载失败: ' + e.message); }
  };
  actions.appendChild(uninstallBtn);

  card.appendChild(top);
  card.appendChild(el('div', { class: 'settings-card-meta' },
    el('div', null, el('span', { class: 'settings-meta-label' }, '包路径'),
      el('span', { class: 'settings-meta-value' }, p.sourcePath || '—')),
    el('div', null, el('span', { class: 'settings-meta-label' }, '入口'),
      el('span', { class: 'settings-meta-value' }, p.entrypoint || '—'))
  ));
  card.appendChild(actions);
  return card;
}

function selectPlugin(pluginId) {
  state.selectedPluginId = pluginId;
  loadPluginConfig(pluginId).then(render);
}

function renderPluginConfigEditor(plugin) {
  const pluginId = plugin.pluginId;
  const configs = state.pluginConfigs[pluginId];
  const panel = el('section', { class: 'settings-panel plugin-config-panel' });
  panel.appendChild(el('div', { class: 'settings-panel-head' },
    el('div', null,
      el('h2', { class: 'settings-panel-title' }, '插件配置 · ' + (plugin.displayName || pluginId)),
      el('p', { class: 'settings-panel-desc' }, '键值参数会注入插件 configure(context)，保存后可用。')),
    el('button', { class: 'btn btn-secondary btn-sm', onclick: function() { state.selectedPluginId = null; render(); } }, '收起')
  ));

  if (!Array.isArray(configs)) {
    panel.appendChild(el('div', { class: 'empty' }, '配置加载中…'));
    return panel;
  }
  const rows = el('div', { class: 'plugin-config-rows' });
  if (configs.length === 0) rows.appendChild(el('div', { class: 'empty' }, '暂无配置，点击“添加配置”。'));
  configs.forEach(function(item, index) {
    const row = el('div', { class: 'plugin-config-row' });
    const keyInput = el('input', { class: 'form-input', placeholder: 'key', value: item.key || '' });
    const valueInput = el('input', { class: 'form-input', placeholder: 'value', value: item.value || '' });
    keyInput.oninput = function() { item.key = keyInput.value; };
    valueInput.oninput = function() { item.value = valueInput.value; };
    row.appendChild(keyInput);
    row.appendChild(valueInput);
    const removeBtn = el('button', { class: 'btn btn-danger btn-sm' }, '删除');
    removeBtn.onclick = function() { configs.splice(index, 1); render(); };
    row.appendChild(removeBtn);
    rows.appendChild(row);
  });
  panel.appendChild(rows);

  const actions = el('div', { class: 'settings-panel-actions' });
  const addBtn = el('button', { class: 'btn btn-secondary' }, '添加配置');
  addBtn.onclick = function() { configs.push({ key: '', value: '' }); render(); };
  const saveBtn = el('button', { class: 'btn btn-primary' }, '保存配置');
  saveBtn.onclick = async function() {
    const payload = configs.filter(function(item) { return item.key && item.key.trim(); });
    saveBtn.textContent = '保存中…';
    saveBtn.disabled = true;
    try {
      await apiRequest(PLUGIN_API + '/' + encodeURIComponent(pluginId) + '/config', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ configs: payload })
      });
      await loadPluginConfig(pluginId);
      render();
      showToast('配置已保存');
    } catch (e) {
      showToast('配置保存失败: ' + e.message);
    } finally {
      saveBtn.textContent = '保存配置';
      saveBtn.disabled = false;
    }
  };
  actions.appendChild(addBtn);
  actions.appendChild(saveBtn);
  panel.appendChild(actions);
  return panel;
}

function iconBtn(glyph, title, handler) {
  return el('button', { class: 'model-card-btn', title: title, onclick: handler }, glyph);
}

function pluginStatusClass(status) {
  if (status === 'ACTIVE') return 'is-active';
  if (status === 'FAILED') return 'is-failed';
  if (status === 'DISABLED') return 'is-disabled';
  return 'is-idle';
}

function pluginStatusLabel(status) {
  const map = { REGISTERED: '已注册', ACTIVE: '运行中', FAILED: '失败', DISABLED: '已禁用', UNINSTALLED: '已卸载' };
  return map[status] || status || '未知';
}

// ── 预设管理 ───────────────────────────────
function renderPresetSettings(body, footer) {
  body.appendChild(el('div', { class: 'form-label' }, 'Agent 预设'));
  for (const preset of state.agentPresets) {
    const card = el('div', { class: 'model-card' });
    card.appendChild(el('div', { style: 'font-weight:500;font-size:13px' }, preset.name));
    card.appendChild(el('div', { style: 'font-size:11px;color:var(--text-muted);margin-top:2px' }, preset.desc));
    if (preset.systemPrompt) {
      card.appendChild(el('div', { style: 'font-size:11px;color:var(--text-muted);margin-top:4px;font-family:var(--mono)' }, 'system: ' + preset.systemPrompt.slice(0, 80)));
    }
    body.appendChild(card);
  }
}

// ── 权限预设 ───────────────────────────────
function renderPermissionSettings(body, footer) {
  body.appendChild(el('div', { class: 'form-label' }, '权限预设'));
  for (const preset of state.permissionPresets) {
    const card = el('div', { class: 'permission-preset-card' });
    card.appendChild(el('div', { style: 'font-weight:500;font-size:13px' }, preset.name));
    card.appendChild(el('div', { style: 'font-size:11px;color:var(--text-muted);margin-top:2px' }, preset.desc));
    const permList = el('div', { class: 'permission-list' });
    for (const [k, v] of Object.entries(preset.permissions)) {
      permList.appendChild(el('span', { class: 'permission-tag ' + (v ? 'allowed' : 'denied') }, k + ': ' + (v ? '✓' : '✗')));
    }
    card.appendChild(permList);
    body.appendChild(card);
  }
}

// ── 飞书 Bot 管理 ──────────────────────────────
// 入站：飞书官方 SDK WebSocket 长连接（免公网回调）；出站：流式编辑占位消息 + Markdown 卡片兜底。

const BOT_STATE_META = {
  CONNECTED: { label: '在线', color: '#22c55e' },
  CONNECTING: { label: '连接中', color: '#f59e0b' },
  ERROR: { label: '异常', color: '#ef4444' },
  IDLE: { label: '离线', color: '#9ca3af' },
};

function botStateMeta(s) { return BOT_STATE_META[s] || BOT_STATE_META.IDLE; }

function renderBotSettings(body, footer) {
  let bots = [];
  let editingId = null; // null=新建

  const introPanel = el('section', { class: 'settings-panel' });
  introPanel.appendChild(el('div', { class: 'settings-panel-head' },
    el('div', null,
      el('h2', { class: 'settings-panel-title' }, '接入说明'),
      el('p', { class: 'settings-panel-desc' },
        '推荐用下方「一键绑定」：飞书扫码确认即可自动创建应用并上线，无需手动配置。'
        + '也支持手动填入已有应用的 App ID / Secret。收发消息走官方 WebSocket 长连接，本机无需公网地址。'
        + '每个飞书会话（单聊/群聊）自动派生独立 Agent，流式回复互不干扰。')),
    el('span', { class: 'settings-pill' }, '一键绑定')
  ));
  const manualSteps = el('details', { style: 'font-size:13px;opacity:.75;line-height:2' });
  manualSteps.appendChild(el('summary', { style: 'cursor:pointer' }, '手动配置（可选）：已有飞书应用时的步骤'));
  const steps = el('ol', { style: 'margin:4px 0 0;padding-left:20px' });
  [
    '在飞书开发者后台创建「企业自建应用」，拿到 App ID 与 App Secret。',
    '应用内添加「机器人」能力；权限开通：im:message（发消息）、im:message.p2p_msg:readonly（收单聊）、im:chat:readonly。',
    '事件与回调 → 订阅方式选择「使用长连接接收事件」，并订阅事件 im.message.receive_v1。',
    '创建版本并发布应用，然后在下方新增 Bot、粘贴凭证并启用。',
  ].forEach(function (t) { steps.appendChild(el('li', null, t)); });
  manualSteps.appendChild(steps);
  introPanel.appendChild(manualSteps);
  body.appendChild(introPanel);

  // ── 一键绑定 ──
  let pairingId = null;
  let pairingTimer = null;
  const pairPanel = el('section', { class: 'settings-panel' });
  pairPanel.appendChild(el('div', { class: 'settings-panel-head' },
    el('div', null,
      el('h2', { class: 'settings-panel-title' }, '一键绑定飞书'),
      el('p', { class: 'settings-panel-desc' },
        '点击开始后打开绑定页，用手机飞书扫码并确认，应用会自动创建——Bot 自动上线，全程无需手动填凭证。')),
    el('span', { class: 'settings-pill' }, '推荐')
  ));
  const pairControls = el('div', { style: 'display:flex;gap:10px;align-items:center;flex-wrap:wrap' });
  const pairNameInput = el('input', { class: 'form-input', style: 'max-width:260px', placeholder: '应用名称（默认 My Harness Bot）' });
  const pairStartBtn = el('button', { class: 'btn btn-primary', onclick: startPairing }, '开始绑定');
  pairControls.appendChild(pairNameInput);
  pairControls.appendChild(pairStartBtn);
  pairPanel.appendChild(pairControls);
  const pairStatus = el('div', { style: 'display:none;margin-top:14px;padding:12px 14px;border:1px solid var(--mh-alias-border-default,#333);border-radius:10px;font-size:13px;line-height:2' });
  pairPanel.appendChild(pairStatus);
  body.appendChild(pairPanel);

  function pairStatusMeta(s) {
    return {
      WAITING: { text: '⏳ 等待扫码确认…', color: '#f59e0b' },
      SAVED: { text: '✅ 绑定成功，Bot 已创建并上线', color: '#22c55e' },
      CANCELLED: { text: '已取消', color: '#9ca3af' },
      FAILED: { text: '❌ 绑定失败', color: '#ef4444' },
      EXPIRED: { text: '⚠️ 二维码已过期，请重新发起', color: '#ef4444' },
    }[s] || { text: s, color: '#9ca3af' };
  }

  async function startPairing() {
    if (pairingId) { await cancelPairing(true); }
    try {
      pairStartBtn.disabled = true;
      const data = await apiRequest(BOT_API + '/pairing', {
        method: 'POST',
        body: JSON.stringify({ botName: pairNameInput.value.trim() || 'My Harness Bot' })
      });
      pairingId = data.pairingId;
      renderPairing(data);
      if (pairingTimer) clearInterval(pairingTimer);
      pairingTimer = setInterval(async function() {
        try {
          const cur = await apiRequest(BOT_API + '/pairing/' + encodeURIComponent(pairingId));
          renderPairing(cur);
          if (cur.status !== 'WAITING') { clearInterval(pairingTimer); pairingTimer = null; }
          if (cur.status === 'SAVED') {
            showToast('绑定成功：Bot「' + (cur.appId || '') + '」已上线');
            await loadBots();
          }
        } catch (e) { /* 轮询失败静默重试 */ }
      }, 2000);
    } catch (e) {
      showToast('发起绑定失败：' + e.message);
    } finally {
      pairStartBtn.disabled = false;
    }
  }

  async function cancelPairing(silent) {
    if (pairingTimer) { clearInterval(pairingTimer); pairingTimer = null; }
    const id = pairingId; pairingId = null;
    if (id) {
      try { await apiRequest(BOT_API + '/pairing/' + encodeURIComponent(id), { method: 'DELETE' }); } catch (e) { /* 忽略 */ }
    }
    if (!silent) {
      pairStatus.style.display = 'none';
      showToast('已取消绑定');
    }
  }

  function renderPairing(data) {
    const meta = pairStatusMeta(data.status);
    pairStatus.style.display = '';
    pairStatus.innerHTML = '';
    pairStatus.appendChild(el('div', { style: 'color:' + meta.color + ';font-weight:600' }, meta.text));
    if (data.userCode) pairStatus.appendChild(el('div', null, '确认码：' + el2text(data.userCode)));
    if (data.error) pairStatus.appendChild(el('div', { style: 'color:#ef4444' }, data.error));
    if (data.status === 'WAITING' && data.url) {
      const row = el('div', { style: 'display:flex;gap:10px;flex-wrap:wrap;margin-top:6px' });
      row.appendChild(el('a', {
        class: 'btn btn-secondary', href: data.url, target: '_blank', rel: 'noopener',
        style: 'text-decoration:none;display:inline-flex;align-items:center'
      }, '打开绑定页（飞书扫码）'));
      row.appendChild(el('button', { class: 'btn btn-secondary', onclick: function() { copyText(data.url); showToast('链接已复制'); } }, '复制链接'));
      row.appendChild(el('button', { class: 'btn btn-danger', onclick: function() { cancelPairing(false); } }, '取消'));
      pairStatus.appendChild(row);
      pairStatus.appendChild(el('div', { style: 'opacity:.6;font-size:12px' },
        '提示：在电脑浏览器打开绑定页后，用手机飞书「扫一扫」页面二维码并确认即可。剩余 ' + Math.ceil((data.expireIn || 0) / 60) + ' 分钟'));
    }
    if (data.status === 'SAVED') {
      pairStatus.appendChild(el('div', { style: 'opacity:.7' },
        '新应用 App ID：' + el2text(data.appId || '') + '，Bot ID：' + el2text(data.botId || '') + '（已启用，可在下方列表管理）'));
      row2 = el('div', { style: 'margin-top:6px' });
      row2.appendChild(el('button', { class: 'btn btn-secondary', onclick: function() { pairStatus.style.display = 'none'; pairingId = null; } }, '完成'));
      pairStatus.appendChild(row2);
    }
  }

  function el2text(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function(c) { return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]; }); }

  function copyText(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).catch(function() {});
    }
  }

  // ── Bot 列表 ──
  const listPanel = el('section', { class: 'settings-panel' });
  listPanel.appendChild(el('div', { class: 'settings-panel-head' },
    el('div', null,
      el('h2', { class: 'settings-panel-title' }, '我的 Bot'),
      el('p', { class: 'settings-panel-desc' }, '启用即建立长连接；状态实时反映连接健康度。')),
    el('button', { class: 'btn btn-secondary', onclick: function() { openForm(null); } }, '+ 新增 Bot')
  ));
  const listBox = el('div', { class: 'bot-list', style: 'display:flex;flex-direction:column;gap:10px' },
    el('div', { style: 'opacity:.5;font-size:13px' }, '加载中…'));
  listPanel.appendChild(listBox);
  body.appendChild(listPanel);

  // ── 表单 ──
  const formPanel = el('section', { class: 'settings-panel' });
  formPanel.appendChild(el('div', { class: 'settings-panel-head' },
    el('div', null,
      el('h2', { class: 'settings-panel-title', id: 'bot-form-title' }, '新增 Bot'),
      el('p', { class: 'settings-panel-desc' },
        'App Secret 保存后写入服务端本地凭据文件（~/.my-harness/.credentials.yaml），页面不回显。'))
  ));
  const form = el('div', { class: 'settings-form-grid' });
  form.appendChild(wrapInput('botId', 'Bot ID', '小写字母/数字/连字符，例如 feishu-main（留空自动生成）'));
  form.appendChild(wrapInput('botName', '展示名', '例如：小傅的飞书助手'));
  form.appendChild(wrapInput('appId', 'App ID', 'cli_a5xxxxxxxxxxxxxxx'));
  const secretGroup = el('div', { class: 'form-group' });
  secretGroup.appendChild(el('label', { class: 'form-label' }, 'App Secret'));
  const secretInput = el('input', { class: 'form-input', type: 'password', 'data-key': 'appSecret', placeholder: '已配置则留空保持不变' });
  secretGroup.appendChild(secretInput);
  form.appendChild(secretGroup);
  form.appendChild(wrapInput('agentBaseId', 'Agent 基础 ID', '会话 Agent 前缀，例如 feishu-assistant'));
  form.appendChild(wrapInput('channelCode', '模型渠道（可选）', '留空使用当前激活渠道'));
  form.appendChild(wrapInput('cwd', 'Agent 工作目录（可选）', '留空使用进程目录'));

  const mentionGroup = el('div', { class: 'form-group' });
  mentionGroup.appendChild(el('label', { class: 'form-label' }, '群聊策略'));
  const mentionCheck = el('input', { type: 'checkbox', style: 'margin-right:8px;vertical-align:middle' });
  mentionGroup.appendChild(el('div', null, mentionCheck, el('span', { style: 'font-size:13px' }, '群聊仅响应 @机器人 的消息（推荐）')));
  form.appendChild(mentionGroup);
  formPanel.appendChild(form);

  const formActions = el('div', { style: 'display:flex;gap:10px;margin-top:16px' });
  formActions.appendChild(el('button', { class: 'btn btn-primary', onclick: saveForm }, '保存'));
  formActions.appendChild(el('button', { class: 'btn btn-secondary', onclick: function() { resetForm(); } }, '重置'));
  formPanel.appendChild(formActions);
  body.appendChild(formPanel);

  function fieldValues() {
    const v = {};
    form.querySelectorAll('[data-key]').forEach(function(i) { v[i.getAttribute('data-key')] = i.value.trim(); });
    return v;
  }

  async function loadBots() {
    try {
      const data = await apiRequest(BOT_API);
      bots = Array.isArray(data) ? data : [];
      renderList();
    } catch (e) {
      listBox.innerHTML = '';
      listBox.appendChild(el('div', { style: 'opacity:.5;font-size:13px' }, '加载失败：' + e.message));
    }
  }

  function renderList() {
    listBox.innerHTML = '';
    if (!bots.length) {
      listBox.appendChild(el('div', { style: 'opacity:.5;font-size:13px' }, '还没有 Bot，点击「新增 Bot」创建第一个。'));
      return;
    }
    bots.forEach(function(b) {
      const meta = botStateMeta(b.connectionState);
      const card = el('div', { class: 'bot-card', style: 'border:1px solid var(--mh-alias-border-default,#333);border-radius:10px;padding:14px 16px;display:flex;flex-direction:column;gap:10px' });
      const top = el('div', { style: 'display:flex;align-items:center;gap:10px;flex-wrap:wrap' });
      const dot = el('span', { class: 'status-dot' + (meta.color === '#22c55e' ? '' : ' offline'),
        style: 'width:9px;height:9px;border-radius:50%;display:inline-block;background:' + meta.color });
      top.appendChild(dot);
      top.appendChild(el('span', { style: 'font-weight:600' }, b.botName || b.botId));
      top.appendChild(el('span', { style: 'font-size:12px;opacity:.6' }, b.botId + ' · ' + b.appId));
      top.appendChild(el('span', { style: 'font-size:12px;color:' + meta.color }, meta.label));
      if (b.enabled) top.appendChild(el('span', { class: 'model-badge-tag' }, '已启用'));
      if (!b.secretConfigured) top.appendChild(el('span', { class: 'model-badge-tag disabled', style: 'color:#f59e0b' }, '缺 Secret'));
      card.appendChild(top);

      const info = el('div', { style: 'font-size:12px;opacity:.6;line-height:1.8' });
      info.appendChild(el('div', null, 'Agent：' + (b.agentBaseId || '-') + ' · 渠道：' + (b.channelCode || '默认') + (b.cwd ? ' · 目录：' + b.cwd : '')));
      if (b.lastError) info.appendChild(el('div', { style: 'color:#ef4444' }, '错误：' + b.lastError));
      card.appendChild(info);

      const actions = el('div', { style: 'display:flex;gap:8px;flex-wrap:wrap' });
      actions.appendChild(el('button', { class: 'btn btn-secondary', onclick: function() { testBot(b); } }, '测试连接'));
      actions.appendChild(el('button', { class: 'btn ' + (b.enabled ? 'btn-secondary' : 'btn-primary'), onclick: function() { toggleBot(b); } }, b.enabled ? '停用' : '启用'));
      actions.appendChild(el('button', { class: 'btn btn-secondary', onclick: function() { openForm(b); } }, '编辑'));
      actions.appendChild(el('button', { class: 'btn btn-danger', onclick: function() { deleteBot(b); } }, '删除'));
      card.appendChild(actions);
      listBox.appendChild(card);
    });
  }

  function openForm(b) {
    editingId = b ? b.botId : null;
    form.querySelector('[data-key="botId"]').value = b ? b.botId : '';
    form.querySelector('[data-key="botId"]').disabled = !!b;
    form.querySelector('[data-key="botName"]').value = b ? (b.botName || '') : '';
    form.querySelector('[data-key="appId"]').value = b ? b.appId : '';
    form.querySelector('[data-key="appId"]').disabled = !!b;
    form.querySelector('[data-key="appSecret"]').value = '';
    form.querySelector('[data-key="agentBaseId"]').value = b ? (b.agentBaseId || '') : '';
    form.querySelector('[data-key="channelCode"]').value = b ? (b.channelCode || '') : '';
    form.querySelector('[data-key="cwd"]').value = b ? (b.cwd || '') : '';
    mentionCheck.checked = b ? !!b.groupRequireMention : true;
    formPanel.querySelector('.settings-panel-title').textContent = b ? ('编辑 Bot：' + (b.botName || b.botId)) : '新增 Bot';
    formPanel.scrollIntoView({ behavior: 'smooth' });
  }

  function resetForm() { openForm(editingId ? bots.find(function(x) { return x.botId === editingId; }) || null : null); }

  async function saveForm() {
    const v = fieldValues();
    if (!editingId && !v.appId) { showToast('App ID 不能为空'); return; }
    if (!editingId && !v.agentBaseId) { showToast('Agent 基础 ID 不能为空'); return; }
    const body = {
      botId: editingId || v.botId || '',
      botName: v.botName || v.botId,
      appId: v.appId,
      appSecret: v.appSecret || '',
      agentBaseId: v.agentBaseId,
      channelCode: v.channelCode || '',
      cwd: v.cwd || '',
      groupRequireMention: mentionCheck.checked,
    };
    try {
      await apiRequest(BOT_API, { method: 'POST', body: JSON.stringify(body) });
      showToast(editingId ? 'Bot 已更新' : 'Bot 已创建，可点击「启用」上线');
      if (!editingId) openForm(null);
      await loadBots();
    } catch (e) {
      showToast('保存失败：' + e.message);
    }
  }

  async function toggleBot(b) {
    try {
      await apiRequest(BOT_API + '/' + encodeURIComponent(b.botId) + (b.enabled ? '/disable' : '/enable'), { method: 'POST' });
      showToast(b.enabled ? '已停用' : '已启用');
      await loadBots();
    } catch (e) {
      showToast('操作失败：' + e.message);
    }
  }

  async function testBot(b) {
    showToast('正在测试连接…');
    try {
      const data = await apiRequest(BOT_API + '/' + encodeURIComponent(b.botId) + '/test', { method: 'POST' });
      const meta = botStateMeta(data.connectionState);
      showToast((data.connectionState === 'CONNECTED') ? '✅ 连接成功，Bot 已在线' : ('状态：' + meta.label + (data.lastError ? '（' + data.lastError + '）' : '')));
      await loadBots();
    } catch (e) {
      showToast('测试失败：' + e.message);
    }
  }

  async function deleteBot(b) {
    if (!confirm('删除 Bot「' + (b.botName || b.botId) + '」？长连接会断开，配置不可恢复。')) return;
    try {
      await apiRequest(BOT_API + '/' + encodeURIComponent(b.botId), { method: 'DELETE' });
      showToast('已删除');
      if (editingId === b.botId) editingId = null;
      await loadBots();
    } catch (e) {
      showToast('删除失败：' + e.message);
    }
  }

  loadBots();
}

/* ================= 协同对话（IM 联合登录 + 参与人 + 共享会话） ================= */
/* 对话持久化在 harness 后端 MySQL；参与人来自 IM 账号体系（联合登录）；
   实时同步走 SSE 事件流；绑定 Agent 的对话在成员发言后自动触发 Agent 回复 */

const COLLAB_API = '/api/collab';
const COLLAB_AUTH_API = '/api/auth';

// 协同运行态（不与主 state 对象混淆，独立挂在 window 作用域）
var collabUser = null;                       // {userId, username, nickname, avatar}
var collabProfileSyncTried = false;          // 本次页面加载是否已尝试过头像/资料同步（避免重复请求）
var collabCollapsed = (function() {          // 协同项目分组折叠状态（持久化）
  try { return JSON.parse(localStorage.getItem('mhCollabCollapsed') || '{}') || {}; } catch (_) { return {}; }
})();
var collabConversations = [];
var collabActiveConvId = localStorage.getItem('collabActiveConvId') || '';
var collabMessages = [];
var collabMembers = [];
var collabActiveConv = null;
var collabLastMessageId = 0;
var collabEventSource = null;
var collabProjects = [];                     // [{projectId, name, ownerUserId, ownerName, ...}]
var collabProjectMembers = {};               // projectId -> [member]

/** token 存取统一走这里：沙箱 iframe（部分内嵌预览）里 localStorage 会抛 SecurityError，不能让它炸掉整页 */
