// "Save project" and "Open project" in the Dataset Tree toolbar (next-5 step 2).
// Save shows what the file holds before the download; Open lists any problem
// and stops, or says what was opened. Text is set with textContent only.
import { APPLICATION_EVENTS, EVENT_TOPICS } from '../event-topics.js';

const LINE_LIST_NOTE = 'A client Line List is saved as its accepted values only, never the source file. Run results are not saved: after Open, seal the input and press Run.';

export function ensureProjectFileButtons(panel) {
  const doc = panel.rootElement.ownerDocument;
  const existing = panel.rootElement.querySelector('[data-project-file="save"]');
  if (existing) return;
  const actions = panel.requireElement('.dataset-toolbar__actions');
  const make = (role, label, title) => {
    const button = doc.createElement('button');
    button.type = 'button';
    button.dataset.projectFile = role;
    button.textContent = label;
    button.title = title;
    return button;
  };
  const save = make('save', 'Save project', 'Save the model and every decision (masters, Project Data, accepted values, skips, settings) in one file.');
  const open = make('open', 'Open project', 'Open a LOADCALC project file. It is checked first; nothing changes if anything does not match.');
  const input = doc.createElement('input');
  input.type = 'file';
  input.accept = '.json,application/json';
  input.hidden = true;
  input.dataset.projectFile = 'file';
  const box = doc.createElement('div');
  box.className = 'project-file-panel';
  box.dataset.projectFile = 'panel';
  box.hidden = true;
  actions.append(save, open, input);
  actions.after(box);

  save.addEventListener('click', () => { void saveProject(panel, { save, box }); });
  open.addEventListener('click', () => input.click());
  input.addEventListener('change', () => {
    const file = input.files?.[0];
    input.value = '';
    if (file) void openProject(panel, { open, box, file });
  });
}

async function saveProject(panel, { save, box }) {
  save.disabled = true;
  try {
    const { collectProjectFile } = await import('./project-file-save.js');
    const result = await collectProjectFile();
    if (result.problems.length) {
      showPanel(box, { title: 'Not saved', tone: 'problem', lines: result.problems });
      return;
    }
    showPanel(box, {
      title: `Save project: ${result.fileName}`,
      rows: result.rows,
      lines: [...result.warnings, LINE_LIST_NOTE],
      actions: [{ label: 'Download', run: () => { download(panel, result); closePanel(box); panel.statusElement.textContent = `Saved ${result.fileName}.`; } }],
    });
  } catch (error) {
    showPanel(box, { title: 'Not saved', tone: 'problem', lines: [error instanceof Error ? error.message : String(error)] });
  } finally {
    save.disabled = false;
  }
}

async function openProject(panel, { open, box, file }) {
  open.disabled = true;
  panel.clearError();
  try {
    const { openProjectFile } = await import('./project-file-open.js');
    const result = await openProjectFile(await file.text(), {
      eventBus: panel.eventBus,
      onProgress: (text) => { panel.statusElement.textContent = text; },
    });
    if (!result.opened) {
      panel.statusElement.textContent = `${file.name} was not opened.`;
      showPanel(box, { title: `Not opened: ${file.name}`, tone: 'problem', lines: result.problems });
      return;
    }
    panel.statusElement.textContent = `Opened ${file.name}.`;
    showPanel(box, { title: `Opened: ${file.name}`, rows: result.rows, lines: result.notes });
    panel.eventBus.publish(APPLICATION_EVENTS.CHANGE_REQUESTED, { viewId: 'LOAD_CALC', source: 'navigation' });
    panel.eventBus.publish(EVENT_TOPICS.LOAD_CALC_SUBTAB_REQUESTED, { tab: 'verify' });
  } catch (error) {
    showPanel(box, { title: `Not opened: ${file.name}`, tone: 'problem', lines: [error instanceof Error ? error.message : String(error)] });
  } finally {
    open.disabled = false;
  }
}

function showPanel(box, { title, tone = 'ok', rows = [], lines = [], actions = [] }) {
  const doc = box.ownerDocument;
  const el = (tag, text, className) => {
    const node = doc.createElement(tag);
    if (text !== undefined) node.textContent = text;
    if (className) node.className = className;
    return node;
  };
  const heading = el('strong', title);
  const children = [heading];
  if (rows.length) {
    const list = el('dl');
    rows.forEach((row) => list.append(el('dt', row.section), el('dd', row.holds)));
    children.push(list);
  }
  if (lines.length) {
    const list = el('ul');
    lines.forEach((line) => list.append(el('li', line)));
    children.push(list);
  }
  const buttons = el('div', undefined, 'project-file-panel__actions');
  actions.forEach((action) => {
    const button = el('button', action.label);
    button.type = 'button';
    button.addEventListener('click', action.run);
    buttons.append(button);
  });
  const close = el('button', actions.length ? 'Cancel' : 'Close');
  close.type = 'button';
  close.addEventListener('click', () => closePanel(box));
  buttons.append(close);
  children.push(buttons);
  box.dataset.tone = tone;
  box.replaceChildren(...children);
  box.hidden = false;
}

function closePanel(box) {
  box.hidden = true;
  box.replaceChildren();
}

function download(panel, { text, fileName }) {
  const doc = panel.rootElement.ownerDocument;
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  const link = doc.createElement('a');
  link.href = url;
  link.download = fileName;
  doc.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
