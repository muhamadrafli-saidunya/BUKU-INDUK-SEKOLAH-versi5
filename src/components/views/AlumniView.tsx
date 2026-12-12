import React, { useMemo, useState } from 'react';
import {
  Award,
  ArrowLeft,
  Search,
  Printer,
  FileSpreadsheet,
  Users,
  CheckCircle2,
  Clock,
  AlertCircle,
  Eye,
  Edit3,
  BookOpen,
  FileCheck,
  Calendar,
  Building2,
  Phone,
  MapPin,
  Filter,
  RotateCcw,
} from 'lucide-react';
import * as XLSX from 'xlsx';
import { useSchool } from '../../context/SchoolContext';
import { Student } from '../../types';
import { cn, formatIndonesianDate } from '../../lib/utils';
import { KopSuratHeader } from '../layout/KopSuratHeader';
import { getStudentGraduationYear, isAlumniStudent } from '../../utils/academicYearHelper';

interface AlumniViewProps {
  onSelectStudentDetail: (studentId: string) => void;
  onEditStudent: (student: Student, initialTab?: 'pribadi' | 'alamat' | 'ortu' | 'kesehatan' | 'masuk' | 'bantuan') => void;
  onOpenSTTBModal: (student: Student) => void;
  onPrintBukuInduk: (studentId: string) => void;
  onBack?: () => void;
  setActiveTab?: (tab: any) => void;
}

const UNKNOWN_YEAR_LABEL = 'Belum Tercatat';

type ReceiptFilter = 'ALL' | 'Sudah Diterima' | 'Belum Diambil' | 'Belum Input Ijazah';
type GenderFilter = 'ALL' | 'L' | 'P';
type SortOption = 'year-desc' | 'year-asc' | 'name-asc' | 'name-desc' | 'nis-asc';

interface YearSummary {
  tahun: string;
  total: number;
  laki: number;
  perempuan: number;
  ijazahDiterima: number;
  belumDiambil: number;
  belumNoIjazah: number;
  lanjutList: string[];
}

export const AlumniView: React.FC<AlumniViewProps> = ({
  onSelectStudentDetail,
  onEditStudent,
  onOpenSTTBModal,
  onPrintBukuInduk,
  onBack,
  setActiveTab,
}) => {
  const { students, schoolProfile, currentRole } = useSchool();

  const [searchTerm, setSearchTerm] = useState('');
  const [selectedYear, setSelectedYear] = useState<string>('ALL');
  const [selectedGender, setSelectedGender] = useState<GenderFilter>('ALL');
  const [selectedReceipt, setSelectedReceipt] = useState<ReceiptFilter>('ALL');
  const [sortBy, setSortBy] = useState<SortOption>('year-desc');

  // Kumpulkan semua data Alumni/Tamatan dengan tahun tamat terstandar
  const allAlumni = useMemo(() => {
    return students
      .filter(isAlumniStudent)
      .map((student) => {
        const tahunTamat = getStudentGraduationYear(student) || UNKNOWN_YEAR_LABEL;
        const noIjazah = (student.sttb?.noIjazah || student.noSeriIjazah || '').trim();
        const statusIjazah: 'Sudah Diterima' | 'Belum Diambil' | 'Belum Input Ijazah' =
          !noIjazah
            ? 'Belum Input Ijazah'
            : student.sttb?.statusTandaTerima === 'Sudah Diterima'
              ? 'Sudah Diterima'
              : 'Belum Diambil';
        return {
          student,
          tahunTamat,
          noIjazah,
          statusIjazah,
        };
      });
  }, [students]);

  // Daftar kandidat siswa untuk input/tandai kelulusan (prioritaskan Kelas 6 atau yang belum tercatat alumni)
  const graduationCandidates = useMemo(() => {
    return [...students]
      .filter((s) => s.status !== 'Mutasi Keluar' && s.status !== 'Drop Out' && s.status !== 'Meninggal')
      .sort((a, b) => {
        const aIs6 = a.kelasSekarang.includes('6') ? 0 : 1;
        const bIs6 = b.kelasSekarang.includes('6') ? 0 : 1;
        if (aIs6 !== bIs6) return aIs6 - bIs6;
        return a.namaLengkap.localeCompare(b.namaLengkap);
      });
  }, [students]);

  // Daftar tahun tamat yang tersedia (terbaru ke terlama, "Belum Tercatat" paling akhir)
  const availableYears = useMemo(() => {
    const set = new Set<string>();
    allAlumni.forEach((item) => set.add(item.tahunTamat));
    return Array.from(set).sort((a, b) => {
      if (a === UNKNOWN_YEAR_LABEL) return 1;
      if (b === UNKNOWN_YEAR_LABEL) return -1;
      return b.localeCompare(a, 'id', { numeric: true });
    });
  }, [allAlumni]);

  // Rekapitulasi per tahun tamat (total, L, P, status ijazah, tujuan sekolah lanjutan)
  const yearSummaries = useMemo<YearSummary[]>(() => {
    const map = new Map<string, YearSummary & { lanjutCount: Map<string, number> }>();

    allAlumni.forEach(({ student, tahunTamat, statusIjazah }) => {
      if (!map.has(tahunTamat)) {
        map.set(tahunTamat, {
          tahun: tahunTamat,
          total: 0,
          laki: 0,
          perempuan: 0,
          ijazahDiterima: 0,
          belumDiambil: 0,
          belumNoIjazah: 0,
          lanjutList: [],
          lanjutCount: new Map(),
        });
      }
      const entry = map.get(tahunTamat)!;
      entry.total += 1;
      if (student.jenisKelamin === 'P') entry.perempuan += 1;
      else entry.laki += 1;

      if (statusIjazah === 'Sudah Diterima') entry.ijazahDiterima += 1;
      else if (statusIjazah === 'Belum Diambil') entry.belumDiambil += 1;
      else entry.belumNoIjazah += 1;

      const tujuan = student.sttb?.melanjutkanKe?.trim();
      if (tujuan) {
        entry.lanjutCount.set(tujuan, (entry.lanjutCount.get(tujuan) || 0) + 1);
      }
    });

    return availableYears.map((tahun) => {
      const entry = map.get(tahun)!;
      const lanjutList = Array.from(entry.lanjutCount.entries())
        .sort((a, b) => b[1] - a[1])
        .slice(0, 3)
        .map(([name, count]) => (count > 1 ? `${name} (${count})` : name));
      return {
        tahun: entry.tahun,
        total: entry.total,
        laki: entry.laki,
        perempuan: entry.perempuan,
        ijazahDiterima: entry.ijazahDiterima,
        belumDiambil: entry.belumDiambil,
        belumNoIjazah: entry.belumNoIjazah,
        lanjutList,
      };
    });
  }, [allAlumni, availableYears]);

  // Statistik keseluruhan (global) & statistik terfilter
  const filteredAlumni = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    const list = allAlumni.filter(({ student, tahunTamat, noIjazah, statusIjazah }) => {
      if (selectedYear !== 'ALL' && tahunTamat !== selectedYear) return false;
      if (selectedGender !== 'ALL' && student.jenisKelamin !== selectedGender) return false;
      if (selectedReceipt !== 'ALL' && statusIjazah !== selectedReceipt) return false;
      if (!q) return true;
      return (
        student.namaLengkap.toLowerCase().includes(q) ||
        student.noInduk.toLowerCase().includes(q) ||
        student.nisn.toLowerCase().includes(q) ||
        student.nik.toLowerCase().includes(q) ||
        noIjazah.toLowerCase().includes(q) ||
        (student.sttb?.noSkhu || '').toLowerCase().includes(q) ||
        (student.sttb?.melanjutkanKe || '').toLowerCase().includes(q) ||
        (student.ayah?.nama || '').toLowerCase().includes(q) ||
        (student.ibu?.nama || '').toLowerCase().includes(q) ||
        (student.alamat || '').toLowerCase().includes(q) ||
        (student.kelurahanDesa || '').toLowerCase().includes(q) ||
        tahunTamat.toLowerCase().includes(q)
      );
    });

    list.sort((a, b) => {
      switch (sortBy) {
        case 'year-desc': {
          if (a.tahunTamat !== b.tahunTamat) {
            if (a.tahunTamat === UNKNOWN_YEAR_LABEL) return 1;
            if (b.tahunTamat === UNKNOWN_YEAR_LABEL) return -1;
            return b.tahunTamat.localeCompare(a.tahunTamat, 'id', { numeric: true });
          }
          return a.student.namaLengkap.localeCompare(b.student.namaLengkap);
        }
        case 'year-asc': {
          if (a.tahunTamat !== b.tahunTamat) {
            if (a.tahunTamat === UNKNOWN_YEAR_LABEL) return 1;
            if (b.tahunTamat === UNKNOWN_YEAR_LABEL) return -1;
            return a.tahunTamat.localeCompare(b.tahunTamat, 'id', { numeric: true });
          }
          return a.student.namaLengkap.localeCompare(b.student.namaLengkap);
        }
        case 'name-asc':
          return a.student.namaLengkap.localeCompare(b.student.namaLengkap);
        case 'name-desc':
          return b.student.namaLengkap.localeCompare(a.student.namaLengkap);
        case 'nis-asc':
          return a.student.noInduk.localeCompare(b.student.noInduk, 'id', { numeric: true });
        default:
          return 0;
      }
    });

    return list;
  }, [allAlumni, searchTerm, selectedYear, selectedGender, selectedReceipt, sortBy]);

  const kpiStats = useMemo(() => {
    const source = selectedYear === 'ALL' && selectedGender === 'ALL' && selectedReceipt === 'ALL' && !searchTerm.trim()
      ? allAlumni
      : filteredAlumni;
    const total = source.length;
    const laki = source.filter((i) => i.student.jenisKelamin === 'L').length;
    const perempuan = source.filter((i) => i.student.jenisKelamin === 'P').length;
    const diterima = source.filter((i) => i.statusIjazah === 'Sudah Diterima').length;
    const belumDiambil = source.filter((i) => i.statusIjazah === 'Belum Diambil').length;
    const belumInput = source.filter((i) => i.statusIjazah === 'Belum Input Ijazah').length;
    const validYearsCount = availableYears.filter((y) => y !== UNKNOWN_YEAR_LABEL).length;
    return { total, laki, perempuan, diterima, belumDiambil, belumInput, validYearsCount };
  }, [allAlumni, filteredAlumni, selectedYear, selectedGender, selectedReceipt, searchTerm, availableYears]);

  const globalTotals = useMemo(() => {
    return yearSummaries.reduce(
      (acc, y) => ({
        total: acc.total + y.total,
        laki: acc.laki + y.laki,
        perempuan: acc.perempuan + y.perempuan,
        ijazahDiterima: acc.ijazahDiterima + y.ijazahDiterima,
        belumDiambil: acc.belumDiambil + y.belumDiambil,
        belumNoIjazah: acc.belumNoIjazah + y.belumNoIjazah,
      }),
      { total: 0, laki: 0, perempuan: 0, ijazahDiterima: 0, belumDiambil: 0, belumNoIjazah: 0 }
    );
  }, [yearSummaries]);

  const hasActiveFilter =
    selectedYear !== 'ALL' || selectedGender !== 'ALL' || selectedReceipt !== 'ALL' || searchTerm.trim() !== '';

  const handleResetFilters = () => {
    setSearchTerm('');
    setSelectedYear('ALL');
    setSelectedGender('ALL');
    setSelectedReceipt('ALL');
    setSortBy('year-desc');
  };

  const handleGoBack = () => {
    if (onBack) onBack();
    else if (setActiveTab) setActiveTab('dashboard');
  };

  const handleExportExcel = () => {
    const wb = XLSX.utils.book_new();

    // Sheet 1: Daftar Alumni/Tamatan
    const detailRows = filteredAlumni.map((item, idx) => {
      const s = item.student;
      return {
        No: idx + 1,
        'Tahun Tamat': item.tahunTamat,
        NIS: s.noInduk || '-',
        NISN: s.nisn || '-',
        NIK: s.nik || '-',
        'Nama Lengkap': s.namaLengkap,
        'L/P': s.jenisKelamin,
        'Tempat Lahir': s.tempatLahir || '-',
        'Tanggal Lahir': s.tanggalLahir ? formatIndonesianDate(s.tanggalLahir) : '-',
        Agama: s.agama || '-',
        'Tahun Masuk': s.tahunMasuk || '-',
        'Tanggal Kelulusan': s.sttb?.tanggalKelulusan ? formatIndonesianDate(s.sttb.tanggalKelulusan) : '-',
        'No. Seri Ijazah': item.noIjazah || '-',
        'No. SKHU': s.sttb?.noSkhu || '-',
        'No. Peserta Ujian': s.sttb?.noPesertaUN || s.noPesertaUN || '-',
        'Status Tanda Terima Ijazah': item.statusIjazah,
        'Tanggal Serah Terima': s.sttb?.tglSerahTerima ? formatIndonesianDate(s.sttb.tglSerahTerima) : '-',
        'Nama Penerima Ijazah': s.sttb?.namaPenerima || '-',
        'Melanjutkan Ke': s.sttb?.melanjutkanKe || '-',
        'Nama Ayah': s.ayah?.nama || '-',
        'Nama Ibu': s.ibu?.nama || '-',
        'No. HP Orang Tua': s.ayah?.noHp || s.ibu?.noHp || s.noHpSiswa || '-',
        Alamat: [s.alamat, s.rt ? `RT ${s.rt}` : '', s.rw ? `RW ${s.rw}` : '', s.kelurahanDesa, s.kecamatan]
          .filter(Boolean)
          .join(', '),
        Catatan: s.sttb?.catatan || '-',
      };
    });

    const wsDetail = XLSX.utils.json_to_sheet(
      detailRows.length > 0
        ? detailRows
        : [{ Keterangan: 'Belum ada data alumni/tamatan yang sesuai filter.' }]
    );
    wsDetail['!cols'] = [
      { wch: 5 },
      { wch: 13 },
      { wch: 12 },
      { wch: 14 },
      { wch: 18 },
      { wch: 28 },
      { wch: 6 },
      { wch: 16 },
      { wch: 18 },
      { wch: 12 },
      { wch: 12 },
      { wch: 18 },
      { wch: 24 },
      { wch: 18 },
      { wch: 16 },
      { wch: 22 },
      { wch: 18 },
      { wch: 22 },
      { wch: 26 },
      { wch: 22 },
      { wch: 22 },
      { wch: 16 },
      { wch: 36 },
      { wch: 28 },
    ];
    XLSX.utils.book_append_sheet(wb, wsDetail, 'Daftar Alumni');

    // Sheet 2: Rekapitulasi Per Tahun Tamat
    const summaryRows = yearSummaries.map((y) => ({
      'Tahun Tamat': y.tahun,
      'Laki-laki (L)': y.laki,
      'Perempuan (P)': y.perempuan,
      'Jumlah Total': y.total,
      'Ijazah Sudah Diterima': y.ijazahDiterima,
      'Ijazah Belum Diambil': y.belumDiambil,
      'Belum Input No. Ijazah': y.belumNoIjazah,
      'Sekolah Lanjutan Terbanyak': y.lanjutList.join('; ') || '-',
    }));
    summaryRows.push({
      'Tahun Tamat': 'TOTAL KESELURUHAN',
      'Laki-laki (L)': globalTotals.laki,
      'Perempuan (P)': globalTotals.perempuan,
      'Jumlah Total': globalTotals.total,
      'Ijazah Sudah Diterima': globalTotals.ijazahDiterima,
      'Ijazah Belum Diambil': globalTotals.belumDiambil,
      'Belum Input No. Ijazah': globalTotals.belumNoIjazah,
      'Sekolah Lanjutan Terbanyak': '-',
    });

    const wsSummary = XLSX.utils.json_to_sheet(summaryRows);
    wsSummary['!cols'] = [
      { wch: 20 },
      { wch: 15 },
      { wch: 15 },
      { wch: 14 },
      { wch: 22 },
      { wch: 22 },
      { wch: 22 },
      { wch: 40 },
    ];
    XLSX.utils.book_append_sheet(wb, wsSummary, 'Rekap Per Tahun');

    const yearSuffix = selectedYear === 'ALL' ? 'Semua_Tahun' : selectedYear.replace(/[^a-zA-Z0-9]/g, '_');
    XLSX.writeFile(wb, `Data_Alumni_Tamatan_${yearSuffix}.xlsx`);
  };

  const handlePrint = () => {
    window.print();
  };

  const pct = (val: number, total: number) => (total > 0 ? Math.round((val / total) * 100) : 0);

  return (
    <div className="space-y-6 pb-16">
      {/* Header Utama (Hidden saat Print) */}
      <div className="no-print flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div className="flex items-start sm:items-center gap-3">
          <button
            type="button"
            onClick={handleGoBack}
            className="p-2 sm:px-3 sm:py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 font-bold text-xs flex items-center gap-1.5 shadow-xs transition-colors shrink-0 cursor-pointer"
            title="Kembali ke Dashboard Utama"
          >
            <ArrowLeft className="w-4 h-4 text-[#003399] dark:text-blue-400" />
            <span className="hidden sm:inline">Kembali</span>
          </button>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-xl md:text-2xl font-extrabold text-slate-900 dark:text-slate-100 tracking-tight">
                Data Alumni / Tamatan
              </h1>
              <span className="px-2.5 py-0.5 rounded-full bg-indigo-100 dark:bg-indigo-950/70 text-indigo-800 dark:text-indigo-200 font-extrabold text-xs">
                {allAlumni.length} Alumni
              </span>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              Daftar lengkap siswa lulus/tamat berdasarkan tahun tamat, jumlah, jenis kelamin, ijazah, sekolah lanjutan, dan data pendukung lainnya
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleExportExcel}
            className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-xs transition-colors cursor-pointer"
          >
            <FileSpreadsheet className="w-4 h-4" />
            <span>Export Excel</span>
          </button>
          <button
            type="button"
            onClick={handlePrint}
            className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#003399] hover:bg-[#002266] text-white text-xs font-bold shadow-xs transition-colors cursor-pointer"
          >
            <Printer className="w-4 h-4" />
            <span>Cetak Laporan</span>
          </button>
          {currentRole !== 'umum' && (
            <select
              onChange={(e) => {
                const s = students.find((item) => item.id === e.target.value);
                if (s) onOpenSTTBModal(s);
                e.currentTarget.value = '';
              }}
              defaultValue=""
              className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-bold text-slate-800 dark:text-slate-200 cursor-pointer max-w-[230px]"
            >
              <option value="" disabled>
                + Input / Update Kelulusan...
              </option>
              {graduationCandidates.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.noInduk} - {s.namaLengkap} ({s.kelasSekarang})
                </option>
              ))}
            </select>
          )}
        </div>
      </div>

      {/* Ringkasan KPI */}
      <div className="no-print grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xs flex items-center justify-between gap-3">
          <div>
            <div className="text-[11px] font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">
              Total Alumni / Tamatan
            </div>
            <div className="text-2xl font-black text-slate-900 dark:text-white mt-0.5 tabular-nums">
              {kpiStats.total}
            </div>
            <div className="text-[11px] text-indigo-600 dark:text-indigo-400 font-semibold mt-0.5">
              {selectedYear === 'ALL'
                ? `${kpiStats.validYearsCount} tahun tamat tercatat`
                : `Angkatan Tahun ${selectedYear}`}
            </div>
          </div>
          <div className="w-11 h-11 rounded-xl bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-300 flex items-center justify-center shrink-0">
            <Award className="w-6 h-6" />
          </div>
        </div>

        <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-blue-200/80 dark:border-blue-900/60 shadow-xs flex items-center justify-between gap-3">
          <div>
            <div className="text-[11px] font-bold uppercase tracking-wide text-blue-700 dark:text-blue-400">
              Laki-laki (L)
            </div>
            <div className="text-2xl font-black text-blue-700 dark:text-blue-300 mt-0.5 tabular-nums">
              {kpiStats.laki}
            </div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400 font-semibold mt-0.5">
              {pct(kpiStats.laki, kpiStats.total)}% dari total tampilan
            </div>
          </div>
          <div className="w-11 h-11 rounded-xl bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-300 flex items-center justify-center shrink-0 font-black text-base">
            L
          </div>
        </div>

        <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-rose-200/80 dark:border-rose-900/60 shadow-xs flex items-center justify-between gap-3">
          <div>
            <div className="text-[11px] font-bold uppercase tracking-wide text-rose-700 dark:text-rose-400">
              Perempuan (P)
            </div>
            <div className="text-2xl font-black text-rose-700 dark:text-rose-300 mt-0.5 tabular-nums">
              {kpiStats.perempuan}
            </div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400 font-semibold mt-0.5">
              {pct(kpiStats.perempuan, kpiStats.total)}% dari total tampilan
            </div>
          </div>
          <div className="w-11 h-11 rounded-xl bg-rose-50 dark:bg-rose-950/60 text-rose-600 dark:text-rose-300 flex items-center justify-center shrink-0 font-black text-base">
            P
          </div>
        </div>

        <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-emerald-200/80 dark:border-emerald-900/60 shadow-xs flex items-center justify-between gap-3">
          <div>
            <div className="text-[11px] font-bold uppercase tracking-wide text-emerald-700 dark:text-emerald-400">
              Ijazah Sudah Diterima
            </div>
            <div className="text-2xl font-black text-emerald-700 dark:text-emerald-300 mt-0.5 tabular-nums">
              {kpiStats.diterima}
            </div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400 font-semibold mt-0.5">
              {kpiStats.belumDiambil} belum diambil • {kpiStats.belumInput} belum bernomor
            </div>
          </div>
          <div className="w-11 h-11 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-300 flex items-center justify-center shrink-0">
            <FileCheck className="w-6 h-6" />
          </div>
        </div>
      </div>

      {/* Rekapitulasi Berdasarkan Tahun Tamat & Jenis Kelamin */}
      <div className="no-print rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xs overflow-hidden">
        <div className="px-4 sm:px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 bg-slate-50/70 dark:bg-slate-800/40">
          <div className="flex items-center gap-2">
            <Calendar className="w-4 h-4 text-[#003399] dark:text-blue-400" />
            <div>
              <h2 className="text-xs sm:text-sm font-extrabold text-slate-900 dark:text-slate-100 uppercase tracking-wide">
                Rekapitulasi Alumni Berdasarkan Tahun Tamat
              </h2>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Klik salah satu baris tahun tamat untuk menyaring daftar alumni di bawah
              </p>
            </div>
          </div>
          {selectedYear !== 'ALL' && (
            <button
              type="button"
              onClick={() => setSelectedYear('ALL')}
              className="self-start sm:self-auto px-2.5 py-1 rounded-lg text-[11px] font-bold bg-indigo-100 dark:bg-indigo-950 text-indigo-800 dark:text-indigo-200 hover:bg-indigo-200 transition-colors cursor-pointer"
            >
              Tampilkan Semua Tahun
            </button>
          )}
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 uppercase text-[10px] font-extrabold tracking-wider">
              <tr>
                <th className="px-4 py-2.5">Tahun Tamat</th>
                <th className="px-3 py-2.5 text-center">Laki-laki (L)</th>
                <th className="px-3 py-2.5 text-center">Perempuan (P)</th>
                <th className="px-3 py-2.5 text-center">Jumlah</th>
                <th className="px-3 py-2.5 text-center">Ijazah Diterima</th>
                <th className="px-3 py-2.5 text-center">Belum Diambil / Input</th>
                <th className="px-4 py-2.5">Sekolah Lanjutan</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {yearSummaries.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-slate-400">
                    Belum ada data alumni/tamatan yang tercatat.
                  </td>
                </tr>
              ) : (
                yearSummaries.map((row) => {
                  const isSelected = selectedYear === row.tahun;
                  return (
                    <tr
                      key={row.tahun}
                      onClick={() => setSelectedYear(isSelected ? 'ALL' : row.tahun)}
                      className={cn(
                        'cursor-pointer transition-colors',
                        isSelected
                          ? 'bg-indigo-50 dark:bg-indigo-950/40'
                          : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                      )}
                    >
                      <td className="px-4 py-2.5 font-extrabold text-slate-900 dark:text-white whitespace-nowrap">
                        <div className="flex items-center gap-2">
                          <span
                            className={cn(
                              'w-2 h-2 rounded-full',
                              isSelected ? 'bg-indigo-600' : 'bg-slate-300 dark:bg-slate-600'
                            )}
                          />
                          <span>{row.tahun === UNKNOWN_YEAR_LABEL ? row.tahun : `Tahun ${row.tahun}`}</span>
                          {isSelected && (
                            <span className="px-1.5 py-0.5 rounded bg-indigo-600 text-white text-[9px] font-bold uppercase">
                              Dipilih
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="px-3 py-2.5 text-center font-bold text-blue-700 dark:text-blue-300 tabular-nums">
                        {row.laki}
                      </td>
                      <td className="px-3 py-2.5 text-center font-bold text-rose-700 dark:text-rose-300 tabular-nums">
                        {row.perempuan}
                      </td>
                      <td className="px-3 py-2.5 text-center tabular-nums">
                        <span className="inline-flex items-center justify-center min-w-[2.25rem] px-2 py-0.5 rounded-md bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 font-extrabold text-[11px]">
                          {row.total}
                        </span>
                      </td>
                      <td className="px-3 py-2.5 text-center font-bold text-emerald-700 dark:text-emerald-300 tabular-nums">
                        {row.ijazahDiterima}
                      </td>
                      <td className="px-3 py-2.5 text-center tabular-nums text-amber-700 dark:text-amber-300 font-semibold">
                        {row.belumDiambil + row.belumNoIjazah}
                      </td>
                      <td className="px-4 py-2.5 text-slate-600 dark:text-slate-300 max-w-xs truncate">
                        {row.lanjutList.length > 0 ? row.lanjutList.join(', ') : '-'}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
            {yearSummaries.length > 0 && (
              <tfoot className="bg-slate-100/90 dark:bg-slate-800/80 border-t-2 border-slate-300 dark:border-slate-700 font-extrabold text-slate-900 dark:text-white text-xs">
                <tr>
                  <td className="px-4 py-2.5 uppercase">Total Keseluruhan</td>
                  <td className="px-3 py-2.5 text-center text-blue-700 dark:text-blue-300 tabular-nums">
                    {globalTotals.laki}
                  </td>
                  <td className="px-3 py-2.5 text-center text-rose-700 dark:text-rose-300 tabular-nums">
                    {globalTotals.perempuan}
                  </td>
                  <td className="px-3 py-2.5 text-center tabular-nums">{globalTotals.total}</td>
                  <td className="px-3 py-2.5 text-center text-emerald-700 dark:text-emerald-300 tabular-nums">
                    {globalTotals.ijazahDiterima}
                  </td>
                  <td className="px-3 py-2.5 text-center text-amber-700 dark:text-amber-300 tabular-nums">
                    {globalTotals.belumDiambil + globalTotals.belumNoIjazah}
                  </td>
                  <td className="px-4 py-2.5 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                    {availableYears.filter((y) => y !== UNKNOWN_YEAR_LABEL).length} angkatan tamat
                  </td>
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      </div>

      {/* Filter & Pencarian */}
      <div className="no-print p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xs space-y-3">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
          <div className="md:col-span-4 relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Cari nama, NIS, NISN, no. ijazah, sekolah lanjutan, ortu..."
              className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs text-slate-900 dark:text-slate-100 placeholder-slate-400 focus:outline-hidden focus:ring-2 focus:ring-[#003399]"
            />
          </div>

          <div className="md:col-span-2">
            <select
              value={selectedYear}
              onChange={(e) => setSelectedYear(e.target.value)}
              aria-label="Filter tahun tamat"
              className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold text-slate-800 dark:text-slate-200"
            >
              <option value="ALL">Semua Tahun Tamat</option>
              {availableYears.map((y) => (
                <option key={y} value={y}>
                  {y === UNKNOWN_YEAR_LABEL ? y : `Tahun ${y}`}
                </option>
              ))}
            </select>
          </div>

          <div className="md:col-span-2">
            <select
              value={selectedGender}
              onChange={(e) => setSelectedGender(e.target.value as GenderFilter)}
              aria-label="Filter jenis kelamin"
              className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold text-slate-800 dark:text-slate-200"
            >
              <option value="ALL">Semua Jenis Kelamin</option>
              <option value="L">Laki-laki (L)</option>
              <option value="P">Perempuan (P)</option>
            </select>
          </div>

          <div className="md:col-span-2">
            <select
              value={selectedReceipt}
              onChange={(e) => setSelectedReceipt(e.target.value as ReceiptFilter)}
              aria-label="Filter status ijazah"
              className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold text-slate-800 dark:text-slate-200"
            >
              <option value="ALL">Semua Status Ijazah</option>
              <option value="Sudah Diterima">Ijazah Sudah Diterima</option>
              <option value="Belum Diambil">Ijazah Belum Diambil</option>
              <option value="Belum Input Ijazah">Belum Input No. Ijazah</option>
            </select>
          </div>

          <div className="md:col-span-2">
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as SortOption)}
              aria-label="Urutkan daftar alumni"
              className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold text-slate-800 dark:text-slate-200"
            >
              <option value="year-desc">Tahun Terbaru</option>
              <option value="year-asc">Tahun Terlama</option>
              <option value="name-asc">Nama A - Z</option>
              <option value="name-desc">Nama Z - A</option>
              <option value="nis-asc">Urut NIS</option>
            </select>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
          <div className="flex items-center gap-1.5 font-semibold">
            <Filter className="w-3.5 h-3.5 text-slate-400" />
            <span>
              Menampilkan <strong className="text-slate-900 dark:text-white">{filteredAlumni.length}</strong> dari{' '}
              <strong className="text-slate-900 dark:text-white">{allAlumni.length}</strong> alumni/tamatan
            </span>
          </div>
          {hasActiveFilter && (
            <button
              type="button"
              onClick={handleResetFilters}
              className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 font-bold cursor-pointer transition-colors"
            >
              <RotateCcw className="w-3 h-3" />
              <span>Reset Filter</span>
            </button>
          )}
        </div>
      </div>

      {/* Tabel Daftar Alumni / Tamatan */}
      <div className="no-print rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-[#002266] text-white uppercase text-[10px] font-bold tracking-wider">
              <tr>
                <th className="p-3 w-10 text-center">No</th>
                <th className="p-3">Siswa & Identitas</th>
                <th className="p-3 text-center">JK</th>
                <th className="p-3">TTL & Agama</th>
                <th className="p-3">Tahun Tamat</th>
                <th className="p-3">Ijazah / SKHU & Status</th>
                <th className="p-3">Melanjutkan Ke</th>
                <th className="p-3">Orang Tua & Kontak</th>
                <th className="p-3 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {filteredAlumni.length === 0 ? (
                <tr>
                  <td colSpan={9} className="text-center py-12 px-4 text-slate-400">
                    <Users className="w-10 h-10 mx-auto mb-2 opacity-40" />
                    <div className="font-bold text-slate-600 dark:text-slate-300">
                      Tidak ada data alumni/tamatan yang ditemukan
                    </div>
                    <div className="text-[11px] mt-1">
                      {hasActiveFilter
                        ? 'Coba ubah filter tahun tamat, jenis kelamin, atau kata kunci pencarian.'
                        : 'Input data kelulusan/ijazah atau ubah status siswa menjadi "Lulus" agar tampil di sini.'}
                    </div>
                  </td>
                </tr>
              ) : (
                filteredAlumni.map(({ student, tahunTamat, noIjazah, statusIjazah }, idx) => {
                  const parentName = student.ayah?.nama || student.ibu?.nama || '-';
                  const phone = student.ayah?.noHp || student.ibu?.noHp || student.noHpSiswa || '';
                  const shortAddress = [student.kelurahanDesa, student.kecamatan].filter(Boolean).join(', ') || student.alamat || '';

                  return (
                    <tr
                      key={student.id}
                      className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors align-top"
                    >
                      <td className="p-3 text-center font-mono text-slate-500 tabular-nums">{idx + 1}</td>

                      <td className="p-3 min-w-[210px]">
                        <div className="flex items-start gap-2.5">
                          <div className="w-9 h-11 rounded-lg bg-slate-200 dark:bg-slate-700 overflow-hidden shrink-0 border border-slate-300 dark:border-slate-600 flex items-center justify-center font-bold text-slate-600 dark:text-slate-300 text-xs">
                            {student.fotoUrl ? (
                              <img
                                src={student.fotoUrl}
                                alt={student.namaLengkap}
                                className="w-full h-full object-cover"
                                referrerPolicy="no-referrer"
                              />
                            ) : (
                              student.namaLengkap.slice(0, 2).toUpperCase()
                            )}
                          </div>
                          <div className="min-w-0">
                            <button
                              type="button"
                              onClick={() => onSelectStudentDetail(student.id)}
                              className="font-extrabold text-slate-900 dark:text-white hover:text-[#003399] dark:hover:text-blue-400 text-left leading-snug cursor-pointer"
                            >
                              {student.namaLengkap}
                            </button>
                            <div className="text-[10px] font-mono text-slate-500 dark:text-slate-400 mt-0.5 space-y-0.5">
                              <div>NIS: {student.noInduk || '-'} • NISN: {student.nisn || '-'}</div>
                              {student.nik && <div>NIK: {student.nik}</div>}
                            </div>
                          </div>
                        </div>
                      </td>

                      <td className="p-3 text-center">
                        <span
                          className={cn(
                            'inline-flex items-center justify-center w-6 h-6 rounded-md text-[11px] font-black',
                            student.jenisKelamin === 'P'
                              ? 'bg-rose-100 text-rose-700 dark:bg-rose-950/70 dark:text-rose-300'
                              : 'bg-blue-100 text-blue-700 dark:bg-blue-950/70 dark:text-blue-300'
                          )}
                        >
                          {student.jenisKelamin}
                        </span>
                      </td>

                      <td className="p-3 min-w-[165px]">
                        <div className="font-semibold text-slate-800 dark:text-slate-200">
                          {student.tempatLahir || '-'}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">
                          {student.tanggalLahir ? formatIndonesianDate(student.tanggalLahir) : '-'}
                        </div>
                        <div className="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5">
                          Agama: {student.agama || '-'}
                        </div>
                      </td>

                      <td className="p-3 min-w-[130px]">
                        <span className="inline-block px-2 py-0.5 rounded-md bg-indigo-100 dark:bg-indigo-950/70 text-indigo-800 dark:text-indigo-200 font-extrabold text-[11px] tabular-nums">
                          {tahunTamat}
                        </span>
                        {student.sttb?.tanggalKelulusan && (
                          <div className="text-[10px] text-slate-500 dark:text-slate-400 mt-1">
                            Lulus: {formatIndonesianDate(student.sttb.tanggalKelulusan)}
                          </div>
                        )}
                        {student.tahunMasuk && (
                          <div className="text-[10px] text-slate-400 dark:text-slate-500 mt-0.5">
                            Masuk: {student.tahunMasuk}
                          </div>
                        )}
                      </td>

                      <td className="p-3 min-w-[190px]">
                        <div className="font-mono text-[11px] font-bold text-slate-800 dark:text-slate-200 break-all">
                          {noIjazah || <span className="italic font-sans font-normal text-slate-400">Belum diinput</span>}
                        </div>
                        {student.sttb?.noSkhu && (
                          <div className="text-[10px] font-mono text-slate-500 dark:text-slate-400 mt-0.5">
                            SKHU: {student.sttb.noSkhu}
                          </div>
                        )}
                        <div className="mt-1">
                          {statusIjazah === 'Sudah Diterima' && (
                            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-emerald-100 dark:bg-emerald-950/70 text-emerald-800 dark:text-emerald-300 text-[10px] font-bold">
                              <CheckCircle2 className="w-3 h-3" />
                              Sudah Diterima
                            </span>
                          )}
                          {statusIjazah === 'Belum Diambil' && (
                            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-amber-100 dark:bg-amber-950/70 text-amber-800 dark:text-amber-300 text-[10px] font-bold">
                              <Clock className="w-3 h-3" />
                              Belum Diambil
                            </span>
                          )}
                          {statusIjazah === 'Belum Input Ijazah' && (
                            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-rose-100 dark:bg-rose-950/70 text-rose-800 dark:text-rose-300 text-[10px] font-bold">
                              <AlertCircle className="w-3 h-3" />
                              Belum Input Ijazah
                            </span>
                          )}
                        </div>
                      </td>

                      <td className="p-3 min-w-[160px]">
                        {student.sttb?.melanjutkanKe ? (
                          <div className="flex items-start gap-1.5 text-slate-800 dark:text-slate-200 font-semibold">
                            <Building2 className="w-3.5 h-3.5 text-indigo-500 shrink-0 mt-0.5" />
                            <span>{student.sttb.melanjutkanKe}</span>
                          </div>
                        ) : (
                          <span className="text-slate-400 italic">Belum tercatat</span>
                        )}
                        {student.sttb?.namaPenerima && (
                          <div className="text-[10px] text-slate-500 dark:text-slate-400 mt-1">
                            Penerima: {student.sttb.namaPenerima}
                            {student.sttb.hubunganPenerima ? ` (${student.sttb.hubunganPenerima})` : ''}
                          </div>
                        )}
                      </td>

                      <td className="p-3 min-w-[170px]">
                        <div className="font-semibold text-slate-800 dark:text-slate-200">{parentName}</div>
                        {phone && (
                          <div className="flex items-center gap-1 text-[10px] text-blue-700 dark:text-blue-400 font-mono mt-0.5">
                            <Phone className="w-3 h-3 shrink-0" />
                            <span>{phone}</span>
                          </div>
                        )}
                        {shortAddress && (
                          <div className="flex items-start gap-1 text-[10px] text-slate-500 dark:text-slate-400 mt-0.5">
                            <MapPin className="w-3 h-3 shrink-0 mt-0.5" />
                            <span className="line-clamp-2">{shortAddress}</span>
                          </div>
                        )}
                      </td>

                      <td className="p-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => onSelectStudentDetail(student.id)}
                            className="p-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-blue-100 dark:hover:bg-blue-900/50 text-slate-700 dark:text-slate-200 hover:text-blue-700 transition-colors cursor-pointer"
                            title="Lihat Detail Siswa"
                          >
                            <Eye className="w-3.5 h-3.5" />
                          </button>
                          {currentRole !== 'umum' && (
                            <>
                              <button
                                type="button"
                                onClick={() => onOpenSTTBModal(student)}
                                className="p-1.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/60 hover:bg-emerald-100 text-emerald-700 dark:text-emerald-300 transition-colors cursor-pointer"
                                title="Edit Data Kelulusan / Ijazah"
                              >
                                <FileCheck className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => onEditStudent(student, 'pribadi')}
                                className="p-1.5 rounded-lg bg-amber-50 dark:bg-amber-950/60 hover:bg-amber-100 text-amber-700 dark:text-amber-300 transition-colors cursor-pointer"
                                title="Edit Data Siswa"
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                              </button>
                            </>
                          )}
                          <button
                            type="button"
                            onClick={() => onPrintBukuInduk(student.id)}
                            className="p-1.5 rounded-lg bg-indigo-50 dark:bg-indigo-950/60 hover:bg-indigo-100 text-indigo-700 dark:text-indigo-300 transition-colors cursor-pointer"
                            title="Cetak Buku Induk Siswa"
                          >
                            <BookOpen className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* ===================== TAMPILAN CETAK RESMI ===================== */}
      <div className="hidden print:block text-black bg-white space-y-4">
        <KopSuratHeader schoolProfile={schoolProfile} />

        <div className="text-center space-y-0.5">
          <h2 className="text-base font-extrabold uppercase tracking-wide underline">
            Daftar Alumni / Tamatan Peserta Didik
          </h2>
          <p className="text-xs font-semibold">
            {selectedYear === 'ALL' ? 'Semua Tahun Tamat' : `Tahun Tamat: ${selectedYear}`}
            {selectedGender !== 'ALL' ? ` • Jenis Kelamin: ${selectedGender === 'L' ? 'Laki-laki' : 'Perempuan'}` : ''}
          </p>
        </div>

        {/* Tabel Rekap Tahun pada Print */}
        <div>
          <h3 className="text-xs font-bold uppercase mb-1">A. Rekapitulasi Berdasarkan Tahun Tamat & Jenis Kelamin</h3>
          <table className="w-full border-collapse border border-black text-[10px]">
            <thead>
              <tr className="bg-slate-100">
                <th className="border border-black px-2 py-1 text-left">Tahun Tamat</th>
                <th className="border border-black px-2 py-1 text-center">Laki-laki (L)</th>
                <th className="border border-black px-2 py-1 text-center">Perempuan (P)</th>
                <th className="border border-black px-2 py-1 text-center">Jumlah</th>
                <th className="border border-black px-2 py-1 text-center">Ijazah Diterima</th>
                <th className="border border-black px-2 py-1 text-center">Belum Diambil / Input</th>
              </tr>
            </thead>
            <tbody>
              {yearSummaries.map((y) => (
                <tr key={y.tahun}>
                  <td className="border border-black px-2 py-1 font-semibold">
                    {y.tahun === UNKNOWN_YEAR_LABEL ? y.tahun : `Tahun ${y.tahun}`}
                  </td>
                  <td className="border border-black px-2 py-1 text-center">{y.laki}</td>
                  <td className="border border-black px-2 py-1 text-center">{y.perempuan}</td>
                  <td className="border border-black px-2 py-1 text-center font-bold">{y.total}</td>
                  <td className="border border-black px-2 py-1 text-center">{y.ijazahDiterima}</td>
                  <td className="border border-black px-2 py-1 text-center">{y.belumDiambil + y.belumNoIjazah}</td>
                </tr>
              ))}
              <tr className="font-bold bg-slate-100">
                <td className="border border-black px-2 py-1">TOTAL</td>
                <td className="border border-black px-2 py-1 text-center">{globalTotals.laki}</td>
                <td className="border border-black px-2 py-1 text-center">{globalTotals.perempuan}</td>
                <td className="border border-black px-2 py-1 text-center">{globalTotals.total}</td>
                <td className="border border-black px-2 py-1 text-center">{globalTotals.ijazahDiterima}</td>
                <td className="border border-black px-2 py-1 text-center">
                  {globalTotals.belumDiambil + globalTotals.belumNoIjazah}
                </td>
              </tr>
            </tbody>
          </table>
        </div>

        {/* Tabel Rincian Alumni pada Print */}
        <div>
          <h3 className="text-xs font-bold uppercase mb-1">B. Daftar Rincian Alumni / Tamatan</h3>
          <table className="w-full border-collapse border border-black text-[9.5px]">
            <thead>
              <tr className="bg-slate-100">
                <th className="border border-black px-1.5 py-1 text-center w-7">No</th>
                <th className="border border-black px-1.5 py-1 text-left">NIS / NISN</th>
                <th className="border border-black px-1.5 py-1 text-left">Nama Lengkap</th>
                <th className="border border-black px-1.5 py-1 text-center w-7">JK</th>
                <th className="border border-black px-1.5 py-1 text-left">TTL</th>
                <th className="border border-black px-1.5 py-1 text-center">Tahun Tamat</th>
                <th className="border border-black px-1.5 py-1 text-left">No. Seri Ijazah</th>
                <th className="border border-black px-1.5 py-1 text-left">Status Ijazah</th>
                <th className="border border-black px-1.5 py-1 text-left">Melanjutkan Ke</th>
                <th className="border border-black px-1.5 py-1 text-left">Orang Tua / HP</th>
              </tr>
            </thead>
            <tbody>
              {filteredAlumni.map(({ student, tahunTamat, noIjazah, statusIjazah }, idx) => (
                <tr key={student.id}>
                  <td className="border border-black px-1.5 py-1 text-center">{idx + 1}</td>
                  <td className="border border-black px-1.5 py-1 font-mono">
                    {student.noInduk}
                    <br />
                    {student.nisn}
                  </td>
                  <td className="border border-black px-1.5 py-1 font-semibold">{student.namaLengkap}</td>
                  <td className="border border-black px-1.5 py-1 text-center">{student.jenisKelamin}</td>
                  <td className="border border-black px-1.5 py-1">
                    {student.tempatLahir}, {student.tanggalLahir ? formatIndonesianDate(student.tanggalLahir) : '-'}
                  </td>
                  <td className="border border-black px-1.5 py-1 text-center font-bold">{tahunTamat}</td>
                  <td className="border border-black px-1.5 py-1 font-mono">{noIjazah || '-'}</td>
                  <td className="border border-black px-1.5 py-1">{statusIjazah}</td>
                  <td className="border border-black px-1.5 py-1">{student.sttb?.melanjutkanKe || '-'}</td>
                  <td className="border border-black px-1.5 py-1">
                    {student.ayah?.nama || student.ibu?.nama || '-'}
                    {(student.ayah?.noHp || student.ibu?.noHp) && (
                      <>
                        <br />
                        {student.ayah?.noHp || student.ibu?.noHp}
                      </>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Tanda Tangan Kepala Sekolah */}
        <div className="flex justify-end pt-6 text-[10.5px]">
          <div className="w-64 text-center">
            <div>
              {schoolProfile.desaKelurahan || schoolProfile.desa || 'Sungai Buluh'}, {formatIndonesianDate(new Date().toISOString())}
            </div>
            <div className="font-semibold mt-0.5">Kepala Sekolah,</div>
            <div className="h-16" />
            <div className="font-bold underline uppercase">{schoolProfile.namaKepalaSekolah || 'Kepala Sekolah'}</div>
            {schoolProfile.nipKepalaSekolah && (
              <div className="font-mono text-[10px]">NIP. {schoolProfile.nipKepalaSekolah}</div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
