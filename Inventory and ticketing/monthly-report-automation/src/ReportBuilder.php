<?php

declare(strict_types=1);

namespace Syseze\MonthlyReport;

use PhpOffice\PhpSpreadsheet\Spreadsheet;
use PhpOffice\PhpSpreadsheet\Style\Alignment;
use PhpOffice\PhpSpreadsheet\Style\Border;
use PhpOffice\PhpSpreadsheet\Style\Fill;
use PhpOffice\PhpSpreadsheet\Worksheet\Worksheet;

/**
 * Builds one branded .xlsx workbook per client: Summary, Assets, Employees,
 * Tickets — colored to match the status badges used in the web portal.
 */
class ReportBuilder
{
    private const BRAND_NAVY = '2B2560';

    private const ASSET_STATUS_COLORS = [
        'Active' => ['C6EFCE', '006100'],
        'Available' => ['D9F2EC', '0F766E'],
        'In Repair' => ['FFEB9C', '9C6500'],
        'Retired' => ['E5E7EB', '4B5563'],
        'Spare' => ['DBEAFE', '1E40AF'],
    ];

    private const EMPLOYEE_STATUS_COLORS = [
        'Active' => ['C6EFCE', '006100'],
        'Disable' => ['E5E7EB', '4B5563'],
        'Delete' => ['FFC7CE', '9C0006'],
        'Retain' => ['DBEAFE', '1E40AF'],
    ];

    private const TICKET_STATUS_COLORS = [
        'New' => ['DBEAFE', '1E40AF'],
        'Processing' => ['FFEB9C', '9C6500'],
        'Awaiting Approval' => ['F5D0FE', '86198F'],
        'Pending' => ['FFE0CC', '9C4500'],
        'Solved' => ['C6EFCE', '006100'],
        'Closed' => ['E5E7EB', '4B5563'],
    ];

    public function build(array $client, array $assets, array $employees, array $tickets, string $monthLabel): Spreadsheet
    {
        $spreadsheet = new Spreadsheet();
        $spreadsheet->removeSheetByIndex(0);

        $this->addSummarySheet($spreadsheet, $client, $assets, $employees, $tickets, $monthLabel);
        $this->addAssetsSheet($spreadsheet, $assets);
        $this->addEmployeesSheet($spreadsheet, $employees);
        $this->addTicketsSheet($spreadsheet, $tickets);

        $spreadsheet->setActiveSheetIndex(0);
        return $spreadsheet;
    }

    private function addSummarySheet(Spreadsheet $spreadsheet, array $client, array $assets, array $employees, array $tickets, string $monthLabel): void
    {
        $sheet = $spreadsheet->createSheet();
        $sheet->setTitle('Summary');

        $sheet->setCellValue('A1', self::sanitizeCell($client['name'] ?? 'Client'));
        $sheet->getStyle('A1')->getFont()->setBold(true)->setSize(16);
        $sheet->setCellValue('A2', "Monthly Asset & Support Report — {$monthLabel}");
        $sheet->getStyle('A2')->getFont()->setItalic(true)->getColor()->setRGB('666666');

        $row = 4;
        $row = $this->writeCountTable($sheet, $row, 'Assets by Status', self::countBy($assets, 'status'), self::ASSET_STATUS_COLORS);
        $row++;
        $row = $this->writeCountTable($sheet, $row, 'Employees by Status', self::countBy($employees, 'status'), self::EMPLOYEE_STATUS_COLORS);
        $row++;

        $open = count(array_filter($tickets, fn ($t) => !in_array($t['status'] ?? '', ['Solved', 'Closed'], true)));
        $closed = count($tickets) - $open;
        $this->writeCountTable($sheet, $row, 'Tickets', ['Open' => $open, 'Closed' => $closed], [
            'Open' => ['FFE0CC', '9C4500'],
            'Closed' => ['C6EFCE', '006100'],
        ]);

        foreach (['A', 'B'] as $col) {
            $sheet->getColumnDimension($col)->setWidth(22);
        }
    }

    private function writeCountTable(Worksheet $sheet, int $startRow, string $title, array $counts, array $colorMap): int
    {
        $sheet->setCellValue("A{$startRow}", $title);
        $sheet->getStyle("A{$startRow}")->getFont()->setBold(true)->setSize(12);
        $startRow++;

        $headerRow = $startRow;
        $sheet->setCellValue("A{$headerRow}", 'Status');
        $sheet->setCellValue("B{$headerRow}", 'Count');
        $this->styleHeaderRow($sheet, "A{$headerRow}:B{$headerRow}");
        $startRow++;

        foreach ($counts as $label => $count) {
            $sheet->setCellValue("A{$startRow}", $label);
            $sheet->setCellValue("B{$startRow}", $count);
            [$fill, $font] = $colorMap[$label] ?? ['F3F4F6', '374151'];
            $sheet->getStyle("A{$startRow}:B{$startRow}")->getFill()
                ->setFillType(Fill::FILL_SOLID)->getStartColor()->setRGB($fill);
            $sheet->getStyle("A{$startRow}:B{$startRow}")->getFont()->getColor()->setRGB($font);
            $startRow++;
        }

        return $startRow;
    }

    private function addAssetsSheet(Spreadsheet $spreadsheet, array $assets): void
    {
        $sheet = $spreadsheet->createSheet();
        $sheet->setTitle('Assets');
        $columns = ['Asset Tag' => 'assetTag', 'Category' => 'category', 'Brand' => 'brand', 'Model' => 'model', 'Serial Number' => 'serialNumber', 'Status' => 'status', 'Location' => 'location', 'Assigned To' => 'assignedTo'];
        $this->writeTable($sheet, $columns, $assets, 'status', self::ASSET_STATUS_COLORS);
    }

    private function addEmployeesSheet(Spreadsheet $spreadsheet, array $employees): void
    {
        $sheet = $spreadsheet->createSheet();
        $sheet->setTitle('Employees');
        $columns = ['Name' => 'name', 'Email' => 'email', 'License Assigned' => 'licenseAssigned', 'Status' => 'status'];
        $this->writeTable($sheet, $columns, $employees, 'status', self::EMPLOYEE_STATUS_COLORS);
    }

    private function addTicketsSheet(Spreadsheet $spreadsheet, array $tickets): void
    {
        $sheet = $spreadsheet->createSheet();
        $sheet->setTitle('Tickets');
        $rows = array_map(function ($t) {
            $t['createdDate'] = self::formatTimestamp($t['createdAt'] ?? null);
            $t['resolvedDate'] = self::formatTimestamp($t['solvedAt'] ?? $t['closedAt'] ?? null);
            return $t;
        }, $tickets);
        $columns = ['Subject' => 'title', 'Status' => 'status', 'Created Date' => 'createdDate', 'Resolved Date' => 'resolvedDate'];
        $this->writeTable($sheet, $columns, $rows, 'status', self::TICKET_STATUS_COLORS);
    }

    private function writeTable(Worksheet $sheet, array $columns, array $rows, ?string $colorField, array $colorMap): void
    {
        $labels = array_keys($columns);
        $keys = array_values($columns);

        foreach ($labels as $i => $label) {
            $col = $this->columnLetter($i);
            $sheet->setCellValue("{$col}1", $label);
        }
        $this->styleHeaderRow($sheet, $this->columnLetter(0) . '1:' . $this->columnLetter(count($labels) - 1) . '1');

        $rowNum = 2;
        foreach ($rows as $row) {
            foreach ($keys as $i => $key) {
                $col = $this->columnLetter($i);
                $sheet->setCellValue("{$col}{$rowNum}", self::sanitizeCell($row[$key] ?? ''));
            }
            if ($colorField !== null) {
                $status = $row[$colorField] ?? '';
                [$fill, $font] = $colorMap[$status] ?? ['F3F4F6', '374151'];
                $range = $this->columnLetter(0) . $rowNum . ':' . $this->columnLetter(count($labels) - 1) . $rowNum;
                $sheet->getStyle($range)->getFill()->setFillType(Fill::FILL_SOLID)->getStartColor()->setRGB($fill);
                $sheet->getStyle($range)->getFont()->getColor()->setRGB($font);
            }
            $rowNum++;
        }

        foreach ($labels as $i => $label) {
            $sheet->getColumnDimension($this->columnLetter($i))->setAutoSize(true);
        }
    }

    private function styleHeaderRow(Worksheet $sheet, string $range): void
    {
        $sheet->getStyle($range)->getFill()->setFillType(Fill::FILL_SOLID)->getStartColor()->setRGB(self::BRAND_NAVY);
        $sheet->getStyle($range)->getFont()->setBold(true)->getColor()->setRGB('FFFFFF');
        $sheet->getStyle($range)->getAlignment()->setHorizontal(Alignment::HORIZONTAL_LEFT);
        $sheet->getStyle($range)->getBorders()->getBottom()->setBorderStyle(Border::BORDER_THIN);
    }

    private function columnLetter(int $index): string
    {
        return \PhpOffice\PhpSpreadsheet\Cell\Coordinate::stringFromColumnIndex($index + 1);
    }

    private static function countBy(array $items, string $field): array
    {
        $counts = [];
        foreach ($items as $item) {
            $value = $item[$field] ?? 'Unspecified';
            $counts[$value] = ($counts[$value] ?? 0) + 1;
        }
        return $counts;
    }

    // CSV/formula-injection guard: PhpSpreadsheet's default value binder
    // treats a string starting with =, +, -, or @ as a live formula. Every
    // value written here can originate from staff-entered free text (asset
    // notes, ticket subjects, client/employee names...) and this workbook
    // is emailed straight to the client with no human review step, so it
    // must never reach Excel as anything but literal text.
    private static function sanitizeCell(mixed $value): mixed
    {
        if (!is_string($value)) {
            return $value;
        }
        return preg_match('/^[=+\-@\t\r]/', $value) === 1 ? "'" . $value : $value;
    }

    private static function formatTimestamp(?string $timestampValue): string
    {
        if (!$timestampValue) {
            return '';
        }
        $time = strtotime($timestampValue);
        return $time ? date('Y-m-d', $time) : '';
    }

    // ------------------------------------------------------------------
    // Admin monthly ticket report (all companies, one workbook + summary)
    // ------------------------------------------------------------------

    /**
     * Per-company ticket stats for [$start, $end):
     *   submitted — created in the month
     *   closed    — resolved/closed in the month
     *   pending   — still open at the end of the month
     *   awaitingApproval — currently waiting on a client approval
     *   avgRating — mean star rating given in the month
     *
     * @return array{rows: array<int, array>, totals: array, monthTickets: array<int, array>}
     */
    public static function monthlyTicketStats(array $clients, array $tickets, int $start, int $end): array
    {
        $rows = [];
        foreach ($clients as $c) {
            if (($c['active'] ?? true) === false) {
                continue;
            }
            $rows[$c['id']] = ['client' => (string) ($c['name'] ?? 'Unknown'), 'submitted' => 0, 'closed' => 0, 'pending' => 0, 'awaitingApproval' => 0, 'ratingSum' => 0, 'ratingCount' => 0];
        }
        $cutoff = min($end, time());
        $monthTickets = [];
        foreach ($tickets as $t) {
            $cid = (string) ($t['clientId'] ?? '');
            if (!isset($rows[$cid])) {
                $rows[$cid] = ['client' => 'Unknown company', 'submitted' => 0, 'closed' => 0, 'pending' => 0, 'awaitingApproval' => 0, 'ratingSum' => 0, 'ratingCount' => 0];
            }
            $created = isset($t['createdAt']) ? (int) strtotime((string) $t['createdAt']) : 0;
            $doneRaw = $t['closedAt'] ?? $t['solvedAt'] ?? null;
            $done = $doneRaw ? (int) strtotime((string) $doneRaw) : 0;
            if ($created >= $start && $created < $end) {
                $rows[$cid]['submitted']++;
                $monthTickets[] = $t + ['_clientName' => $rows[$cid]['client']];
            }
            if ($done && $done >= $start && $done < $end) {
                $rows[$cid]['closed']++;
            }
            if ($created && $created < $cutoff && (!$done || $done >= $cutoff)) {
                $rows[$cid]['pending']++;
            }
            if (($t['status'] ?? '') === 'Awaiting Approval') {
                $rows[$cid]['awaitingApproval']++;
            }
            $rated = isset($t['feedbackAt']) ? (int) strtotime((string) $t['feedbackAt']) : 0;
            if (!empty($t['rating']) && $rated >= $start && $rated < $end) {
                $rows[$cid]['ratingSum'] += (int) $t['rating'];
                $rows[$cid]['ratingCount']++;
            }
        }
        $totals = ['submitted' => 0, 'closed' => 0, 'pending' => 0, 'awaitingApproval' => 0, 'ratingSum' => 0, 'ratingCount' => 0];
        foreach ($rows as &$r) {
            $r['avgRating'] = $r['ratingCount'] ? round($r['ratingSum'] / $r['ratingCount'], 2) : null;
            foreach ($totals as $k => $_) {
                $totals[$k] += $r[$k];
            }
        }
        unset($r);
        $totals['avgRating'] = $totals['ratingCount'] ? round($totals['ratingSum'] / $totals['ratingCount'], 2) : null;
        $rows = array_values($rows);
        usort($rows, fn ($a, $b) => [$b['submitted'], $a['client']] <=> [$a['submitted'], $b['client']]);
        return ['rows' => $rows, 'totals' => $totals, 'monthTickets' => $monthTickets];
    }

    public function buildAdminTicketReport(array $stats, string $monthLabel): Spreadsheet
    {
        $spreadsheet = new Spreadsheet();
        $sheet = $spreadsheet->getActiveSheet();
        $sheet->setTitle('Summary');
        $sheet->setCellValue('A1', 'Monthly Ticket Report — ' . $monthLabel);
        $sheet->getStyle('A1')->getFont()->setBold(true)->setSize(16);
        $headers = ['Company', 'Submitted', 'Closed', 'Pending', 'Awaiting approval', 'Avg rating'];
        foreach ($headers as $i => $h) {
            $sheet->setCellValue($this->columnLetter($i) . '3', $h);
        }
        $this->styleHeaderRow($sheet, 'A3:F3');
        $row = 4;
        foreach (array_merge($stats['rows'], [['client' => 'TOTAL'] + $stats['totals']]) as $r) {
            $vals = [self::sanitizeCell($r['client']), $r['submitted'], $r['closed'], $r['pending'], $r['awaitingApproval'], $r['avgRating'] ?? ''];
            foreach ($vals as $i => $v) {
                $sheet->setCellValue($this->columnLetter($i) . $row, $v);
            }
            if ($r['client'] === 'TOTAL') {
                $sheet->getStyle("A{$row}:F{$row}")->getFont()->setBold(true);
            }
            $row++;
        }
        foreach (range(0, 5) as $i) {
            $sheet->getColumnDimension($this->columnLetter($i))->setAutoSize(true);
        }

        $detail = $spreadsheet->createSheet();
        $detail->setTitle('Tickets');
        $rows = array_map(function ($t) {
            return [
                'ref' => (string) (($t['ref'] ?? '') ?: 'TKT-' . strtoupper(substr((string) $t['id'], 0, 6))),
                'client' => $t['_clientName'] ?? '',
                'title' => $t['title'] ?? '',
                'requester' => $t['requesterName'] ?? ($t['requester'] ?? ''),
                'status' => $t['status'] ?? '',
                'assignee' => $t['assignedToName'] ?? ($t['assignedTo'] ?? ''),
                'created' => self::formatTimestamp($t['createdAt'] ?? null),
                'resolved' => self::formatTimestamp($t['closedAt'] ?? $t['solvedAt'] ?? null),
                'rating' => $t['rating'] ?? '',
            ];
        }, $stats['monthTickets']);
        $this->writeTable($detail, ['Ref' => 'ref', 'Company' => 'client', 'Title' => 'title', 'Requester' => 'requester', 'Status' => 'status', 'Assigned to' => 'assignee', 'Created' => 'created', 'Resolved' => 'resolved', 'Rating' => 'rating'], $rows, 'status', self::TICKET_STATUS_COLORS);

        $spreadsheet->setActiveSheetIndex(0);
        return $spreadsheet;
    }

    public static function adminReportHtml(array $stats, string $monthLabel, string $portalUrl): string
    {
        $e = fn ($s) => htmlspecialchars((string) $s, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8');
        $t = $stats['totals'];
        $cells = '';
        foreach ($stats['rows'] as $r) {
            $cells .= '<tr>'
                . '<td style="padding:8px 10px;border-bottom:1px solid #e2e8f0;font-weight:600;color:#0f172a">' . $e($r['client']) . '</td>'
                . '<td style="padding:8px 10px;border-bottom:1px solid #e2e8f0;text-align:right">' . (int) $r['submitted'] . '</td>'
                . '<td style="padding:8px 10px;border-bottom:1px solid #e2e8f0;text-align:right;color:#047857">' . (int) $r['closed'] . '</td>'
                . '<td style="padding:8px 10px;border-bottom:1px solid #e2e8f0;text-align:right;color:' . ($r['pending'] ? '#b45309;font-weight:700' : '#334155') . '">' . (int) $r['pending'] . '</td>'
                . '<td style="padding:8px 10px;border-bottom:1px solid #e2e8f0;text-align:right">' . (int) $r['awaitingApproval'] . '</td>'
                . '<td style="padding:8px 10px;border-bottom:1px solid #e2e8f0;text-align:right">' . ($r['avgRating'] !== null ? $e($r['avgRating']) . ' ★' : '—') . '</td>'
                . '</tr>';
        }
        $kpi = function ($label, $value, $color) use ($e) {
            return '<td style="padding:12px;background:#f8fafc;border-radius:10px;text-align:center"><div style="font-size:24px;font-weight:700;color:' . $color . '">' . $e($value) . '</div><div style="font-size:12px;color:#64748b">' . $e($label) . '</div></td>';
        };
        return '<!doctype html><html><body style="margin:0;background:#f4f5fb;font-family:-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif">'
            . '<table width="100%" cellpadding="0" cellspacing="0" style="padding:24px 12px"><tr><td align="center">'
            . '<table width="100%" cellpadding="0" cellspacing="0" style="max-width:680px;background:#fff;border-radius:16px;overflow:hidden">'
            . '<tr><td style="background:#151b45;background-image:linear-gradient(135deg,#111745,#2a1b66 60%,#7a1d55);padding:22px 28px;color:#fff;font-size:18px;font-weight:700">SysEze · Monthly Ticket Report<div style="font-size:13px;font-weight:400;color:#c7d2fe">' . $e($monthLabel) . '</div></td></tr>'
            . '<tr><td style="padding:24px 28px">'
            . '<table width="100%" cellspacing="8" cellpadding="0"><tr>'
            . $kpi('Submitted', $t['submitted'], '#4f46e5') . $kpi('Closed', $t['closed'], '#047857') . $kpi('Pending', $t['pending'], '#b45309') . $kpi('Avg rating', $t['avgRating'] !== null ? $t['avgRating'] . ' ★' : '—', '#d97706')
            . '</tr></table>'
            . '<table width="100%" cellspacing="0" cellpadding="0" style="margin-top:18px;font-size:14px;color:#334155;border-collapse:collapse">'
            . '<tr style="background:#2B2560;color:#fff;font-size:12px;text-transform:uppercase;letter-spacing:.04em"><th align="left" style="padding:8px 10px">Company</th><th align="right" style="padding:8px 10px">Submitted</th><th align="right" style="padding:8px 10px">Closed</th><th align="right" style="padding:8px 10px">Pending</th><th align="right" style="padding:8px 10px">Approval</th><th align="right" style="padding:8px 10px">Rating</th></tr>'
            . $cells . '</table>'
            . '<p style="font-size:13px;color:#64748b;margin-top:18px">"Pending" = still open at the end of the month. The attached workbook lists every ticket submitted in ' . $e($monthLabel) . '.</p>'
            . '<a href="' . $e($portalUrl) . '/reports" style="display:inline-block;margin-top:8px;background:#4f46e5;color:#fff;text-decoration:none;font-weight:600;padding:11px 20px;border-radius:10px">Open reports</a>'
            . '</td></tr></table></td></tr></table></body></html>';
    }
}
