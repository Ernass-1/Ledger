import { useState } from "react";

export default function useReportingState(today) {
  const [reportMonth,setReportMonth] = useState(today().slice(0,7));
  const [reportFrom,setReportFrom] = useState("");
  const [reportTo,setReportTo] = useState("");
  const [reportType,setReportType] = useState("All");
  const [reportCategory,setReportCategory] = useState("All");
  const [recapYear,setRecapYear] = useState(String(new Date().getFullYear()));
  const [categoryCompareMode,setCategoryCompareMode] = useState("month");
  return { reportMonth, reportFrom, reportTo, reportType, reportCategory, recapYear, categoryCompareMode, setReportMonth, setReportFrom, setReportTo, setReportType, setReportCategory, setRecapYear, setCategoryCompareMode };
}
