// Categories: default categories plus user-created ones.
let categories = [];
let editingId = null;
const modal = $('#categoryModal');

function renderGroup(type) {
  const items = categories.filter((category) => category.type === type);
  if (!items.length) return emptyState(`No ${type} categories`, 'Add one to get started.');
  return items.map((category) => `<div class="category-item">
    <span class="swatch" style="background:${escapeHtml(category.color ?? '#94a3b8')}" aria-hidden="true"></span>
    <div class="category-item__body">
      <div class="category-item__name">${escapeHtml(category.name)}</div>
      <div class="list__sub">${category.is_default ? 'Default category' : 'Custom category'}</div>
    </div>
    <div class="row-actions">
      <button class="link-button" type="button" data-edit="${escapeHtml(category.id)}">Edit</button>
      ${category.is_default ? '' : `<button class="link-button link-button--danger" type="button" data-delete="${escapeHtml(category.id)}">Delete</button>`}
    </div>
  </div>`).join('');
}

async function load() {
  try {
    categories = await getCategories();
    $('#expenseCategories').innerHTML = renderGroup('expense');
    $('#incomeCategories').innerHTML = renderGroup('income');
  } catch (error) {
    showToast(friendlyError(error), 'error');
  }
}

function openModal(id = null) {
  editingId = id;
  $('#categoryError').textContent = '';
  const category = id ? categories.find((item) => item.id === id) : null;
  $('#categoryModalTitle').textContent = category ? 'Edit category' : 'Add category';
  $('#categoryName').value = category?.name ?? '';
  $('#categoryType').value = category?.type ?? 'expense';
  $('#categoryColor').value = /^#[0-9a-f]{6}$/i.test(category?.color ?? '') ? category.color : '#0f9d76';
  $('#categoryType').disabled = Boolean(category);
  modal.showModal();
}

$('#addCategoryBtn').addEventListener('click', () => openModal());
$('#closeCategoryModal').addEventListener('click', () => modal.close());
$('#cancelCategoryModal').addEventListener('click', () => modal.close());
modal.addEventListener('click', (event) => { if (event.target === modal) modal.close(); });

$('#categoryForm').addEventListener('submit', async (event) => {
  event.preventDefault();
  const button = $('#saveCategory');
  $('#categoryError').textContent = '';
  const name = $('#categoryName').value.trim();
  if (!name) {
    $('#categoryError').textContent = 'Enter a category name.';
    return;
  }
  try {
    setButtonLoading(button, true, 'Saving...');
    const values = { name, type: $('#categoryType').value, color: $('#categoryColor').value };
    if (editingId) await updateCategory(editingId, values);
    else await createCategory(values);
    modal.close();
    showToast(editingId ? 'Category updated' : 'Category added', 'success');
    await load();
  } catch (error) {
    const message = friendlyError(error);
    $('#categoryError').textContent = /duplicate key|unique constraint/i.test(message)
      ? 'A category with that name and type already exists.'
      : message;
  } finally {
    setButtonLoading(button, false);
  }
});

document.addEventListener('click', async (event) => {
  const editId = event.target.dataset.edit;
  const deleteId = event.target.dataset.delete;
  if (editId) { openModal(editId); return; }
  if (deleteId && confirm('Delete this category? Its transactions will become Uncategorized.')) {
    try {
      await deleteCategory(deleteId);
      showToast('Category deleted', 'success');
      await load();
    } catch (error) {
      showToast(friendlyError(error), 'error');
    }
  }
});

ready.then(load);
