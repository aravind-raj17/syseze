import { useState } from 'react';
import { useParams } from 'react-router-dom';
import { useClients } from '../hooks/useClients';
import { useClientEmployees } from '../hooks/useClientEmployees';
import { createEmployee, updateEmployee } from '../lib/employees';
import { exportEmployeesCSV, exportEmployeesXLSX, exportEmployeesPDF } from '../lib/employeeExport';
import { useAuth } from '../auth/AuthContext';
import { EMPTY_EMPLOYEE_FORM } from '../employeeConstants';
import EmployeeStatusBadge from '../components/EmployeeStatusBadge';
import EmployeeFormDialog from '../components/EmployeeFormDialog';
import EmployeeBulkUploadDialog from '../components/EmployeeBulkUploadDialog';
import CompanyHeader, { heroBtn, heroBtnPrimary } from '../components/CompanyHeader';
import Icon from '../components/ui/Icon';
import ExportMenu from '../components/ExportMenu';

export default function EmployeeList() {
  const { clientId } = useParams();
  const { currentUser, isAdmin, isManager } = useAuth();
  const readOnly = isManager;
  const { clients } = useClients();
  const { employees, loading } = useClientEmployees(clientId);

  const [formOpen, setFormOpen] = useState(false);
  const [editingEmployee, setEditingEmployee] = useState(null);
  const [saving, setSaving] = useState(false);
  const [bulkOpen, setBulkOpen] = useState(false);
  const [importNotice, setImportNotice] = useState('');

  const client = clients.find((c) => c.id === clientId);
  const exportFilenameBase = client ? `${client.code}-employees` : 'employees';

  const openNew = () => {
    setEditingEmployee(null);
    setFormOpen(true);
  };
  const openEdit = (employee) => {
    setEditingEmployee(employee);
    setFormOpen(true);
  };

  const handleSave = async (values) => {
    setSaving(true);
    try {
      if (editingEmployee) {
        await updateEmployee(editingEmployee.id, clientId, editingEmployee, values, currentUser.email);
      } else {
        await createEmployee(clientId, client?.name || '', values, currentUser.email);
      }
      setFormOpen(false);
    } finally {
      setSaving(false);
    }
  };

  const handleImported = (count) => {
    setImportNotice(`Imported ${count} employee${count === 1 ? '' : 's'}.`);
    setTimeout(() => setImportNotice(''), 5000);
  };

  return (
    <div className="page">
      <CompanyHeader client={client} clientId={clientId} active="employees">
        <ExportMenu
          label="Download report ▾"
          buttonClassName={heroBtn}
          disabled={employees.length === 0}
          options={[
            { label: 'Excel (.xlsx)', onSelect: () => exportEmployeesXLSX(employees, exportFilenameBase) },
            { label: 'PDF', onSelect: () => exportEmployeesPDF(employees, exportFilenameBase, `${client?.name || ''} — Employees`) },
            { label: 'CSV', onSelect: () => exportEmployeesCSV(employees, exportFilenameBase) },
          ]}
        />
        {!readOnly && <button type="button" onClick={() => setBulkOpen(true)} className={heroBtn}>Bulk upload</button>}
        {!readOnly && <button type="button" onClick={openNew} className={heroBtnPrimary}><Icon name="plus" className="h-4 w-4" /> Add employee</button>}
      </CompanyHeader>

      {importNotice && (
        <p className="rounded-lg bg-green-50 px-3 py-2 text-sm text-green-700 dark:bg-green-500/10 dark:text-green-400">
          {importNotice}
        </p>
      )}

      {loading ? (
        <p className="text-sm text-slate-500 dark:text-slate-400">Loading employees…</p>
      ) : (
        <div className="card overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="table-head">
              <tr>
                <th className="px-4 py-3">Name</th>
                <th className="px-4 py-3">Email ID</th>
                <th className="px-4 py-3">Organization Name</th>
                <th className="px-4 py-3">License Assigned</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3" />
              </tr>
            </thead>
            <tbody>
              {employees.map((e) => (
                <tr key={e.id} className="table-row hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                  <td className="px-4 py-3 font-medium text-slate-900 dark:text-white">{e.name}</td>
                  <td className="px-4 py-3 text-slate-500 dark:text-slate-400">{e.email}</td>
                  <td className="px-4 py-3 dark:text-slate-200">{e.organizationName}</td>
                  <td className="px-4 py-3 dark:text-slate-200">{e.licenseAssigned || '—'}</td>
                  <td className="px-4 py-3"><EmployeeStatusBadge status={e.status} /></td>
                  <td className="px-4 py-3">
                    <div className="flex justify-end">
                      {!readOnly && <button
                        type="button"
                        onClick={() => openEdit(e)}
                        className="rounded-lg border border-slate-300 px-2 py-1 text-xs font-medium text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                      >
                        Edit
                      </button>}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {!loading && employees.length === 0 && (
        <p className="text-sm text-slate-500 dark:text-slate-400">No employees added for this organization yet.</p>
      )}

      <EmployeeFormDialog
        open={formOpen}
        title={editingEmployee ? 'Edit employee' : 'Add employee'}
        organizationName={client?.name || ''}
        initialValues={editingEmployee ? { name: editingEmployee.name, email: editingEmployee.email, licenseAssigned: editingEmployee.licenseAssigned, status: editingEmployee.status } : EMPTY_EMPLOYEE_FORM}
        saving={saving}
        isAdmin={isAdmin}
        onSave={handleSave}
        onClose={() => setFormOpen(false)}
      />

      <EmployeeBulkUploadDialog
        open={bulkOpen}
        clientId={clientId}
        organizationName={client?.name || ''}
        changedBy={currentUser.email}
        onClose={() => setBulkOpen(false)}
        onImported={handleImported}
      />
    </div>
  );
}
