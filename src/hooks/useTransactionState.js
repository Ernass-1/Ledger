import { useState } from "react";

export default function useTransactionState(today) {
  const [showForm,setShowForm] = useState(false);
  const [templateName,setTemplateName] = useState("");
  const [editingId,setEditingId] = useState(null);
  const [pendingDelete,setPendingDelete] = useState(null);
  const [bulkDeleteConfirm,setBulkDeleteConfirm] = useState(null);
  const [bulkCategoryPreview,setBulkCategoryPreview] = useState(null);
  const [search,setSearch] = useState("");
  const [selectedEntryIds,setSelectedEntryIds] = useState([]);
  const [transactionPage,setTransactionPage] = useState(0);
  const [savedFilterName,setSavedFilterName] = useState("");
  const [importPreview,setImportPreview] = useState(null);
  const [filter,setFilter] = useState("All");
  const [dateFrom,setDateFrom] = useState("");
  const [dateTo,setDateTo] = useState("");
  const [accountFilter,setAccountFilter] = useState("All");
  const [categoryFilter,setCategoryFilter] = useState("All");
  const [tagFilter,setTagFilter] = useState("All");
  const [minAmount,setMinAmount] = useState("");
  const [maxAmount,setMaxAmount] = useState("");
  const [showAdvancedFilters,setShowAdvancedFilters] = useState(false);
  const [deletedEntry,setDeletedEntry] = useState(null);
  const [form,setForm] = useState({title:"",amount:"",type:"expense",category:"Everyday",account:"card",fromAccount:"card",toAccount:"cash",date:today(),note:"",tags:""});
  return { showForm, templateName, editingId, pendingDelete, bulkDeleteConfirm, bulkCategoryPreview, search, selectedEntryIds, transactionPage, savedFilterName, importPreview, filter, dateFrom, dateTo, accountFilter, categoryFilter, tagFilter, minAmount, maxAmount, showAdvancedFilters, deletedEntry, form, setShowForm, setTemplateName, setEditingId, setPendingDelete, setBulkDeleteConfirm, setBulkCategoryPreview, setSearch, setSelectedEntryIds, setTransactionPage, setSavedFilterName, setImportPreview, setFilter, setDateFrom, setDateTo, setAccountFilter, setCategoryFilter, setTagFilter, setMinAmount, setMaxAmount, setShowAdvancedFilters, setDeletedEntry, setForm };
}
