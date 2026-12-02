import React, { useState, useEffect } from 'react';
import { flushSync } from 'react-dom';
import { AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, PieChart, Pie, Cell, Legend } from 'recharts';
import { Wallet, TrendingUp, TrendingDown, ArrowUpRight, ArrowDownRight, RefreshCw, Image as ImageIcon, X, Calendar, Printer } from 'lucide-react';
import { supabase } from '../supabaseClient';

const COLORS = ['#6366F1', '#34D399', '#EF4444', '#F59E0B', '#A78BFA', '#EC4899'];

function Dashboard({ refreshTrigger, onDataChange }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [viewingReceiptUrl, setViewingReceiptUrl] = useState(null); // 영수증 보기 모달 상태 추가
  const [selectedYear, setSelectedYear] = useState(new Date().getFullYear()); // 조회 연도 선택 상태
  const [isPrinting, setIsPrinting] = useState(false);

  useEffect(() => {
    const onBeforePrint = () => {
      flushSync(() => setIsPrinting(true));
    };
    const onAfterPrint = () => {
      setIsPrinting(false);
    };
    window.addEventListener('beforeprint', onBeforePrint);
    window.addEventListener('afterprint', onAfterPrint);
    return () => {
      window.removeEventListener('beforeprint', onBeforePrint);
      window.removeEventListener('afterprint', onAfterPrint);
    };
  }, []);

  const handlePrint = () => {
    setIsPrinting(true);
    setTimeout(() => {
      window.print();
    }, 150);
  };

  const getTodayString = () => {
    const today = new Date();
    const year = today.getFullYear();
    const month = String(today.getMonth() + 1).padStart(2, '0');
    const date = String(today.getDate()).padStart(2, '0');
    const dayNames = ['일요일', '월요일', '화요일', '수요일', '목요일', '금요일', '토요일'];
    const dayName = dayNames[today.getDay()];
    return `${year}년 ${month}월 ${date}일 (${dayName})`;
  };

  const fetchDashboardData = async () => {
    try {
      setLoading(true);
      
      // 1) 전체 거래 정보 가져오기 (대시보드 통계 연산용)
      const { data: transactions, error: txError } = await supabase
        .from('transactions')
        .select('type, amount, date, category');
        
      if (txError) throw txError;
      
      // 2) 최근 거래 내역 (최대 10개)
      const { data: recentTransactions, error: recentError } = await supabase
        .from('transactions')
        .select('*')
        .order('date', { ascending: false })
        .order('id', { ascending: false })
        .limit(10);
        
      if (recentError) throw recentError;

      // --- 통계 가공 시작 ---
      const txList = transactions || [];
      
      // 1) 전체 잔액
      const totalBalance = txList.reduce((acc, tx) => {
        return tx.type === 'IN' ? acc + tx.amount : acc - tx.amount;
      }, 0);

      // 2) 이번 달 총 입금/출금
      const today = new Date();
      const currentMonth = today.toISOString().slice(0, 7); // YYYY-MM
      const thisMonthTransactions = txList.filter(tx => tx.date && tx.date.startsWith(currentMonth));
      
      const monthlyIncome = thisMonthTransactions
        .filter(tx => tx.type === 'IN')
        .reduce((acc, tx) => acc + tx.amount, 0);
        
      const monthlyExpense = thisMonthTransactions
        .filter(tx => tx.type === 'OUT')
        .reduce((acc, tx) => acc + tx.amount, 0);

      // 3) 카테고리별 지출 통계 (이번 달 기준)
      const expenseThisMonth = thisMonthTransactions.filter(tx => tx.type === 'OUT');
      const categoryMap = {};
      expenseThisMonth.forEach(tx => {
        categoryMap[tx.category] = (categoryMap[tx.category] || 0) + tx.amount;
      });
      const categoryStats = Object.keys(categoryMap)
        .map(cat => ({ category: cat, value: categoryMap[cat] }))
        .sort((a, b) => b.value - a.value);

      setData({
        totalBalance,
        monthlyIncome,
        monthlyExpense,
        recentTransactions: recentTransactions || [],
        categoryStats,
        transactions: txList
      });
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchDashboardData();
  }, [refreshTrigger]);

  // 거래 내역이 존재하는 연도 목록 추출 (중복 제거, 내림차순 정렬)
  const availableYears = React.useMemo(() => {
    if (!data || !data.transactions) return [new Date().getFullYear()];
    const years = data.transactions
      .map(tx => tx.date ? tx.date.slice(0, 4) : null)
      .filter(Boolean)
      .map(Number);
    return Array.from(new Set([new Date().getFullYear(), ...years])).sort((a, b) => b - a);
  }, [data]);

  // 선택된 연도의 1월~12월 입출금 추이 데이터 계산
  const monthlyTrend = React.useMemo(() => {
    if (!data || !data.transactions) return [];
    return Array.from({ length: 12 }, (_, i) => {
      const monthNumber = i + 1;
      const monthStr = String(monthNumber).padStart(2, '0');
      const monthPrefix = `${selectedYear}-${monthStr}`;
      
      const monthTxs = data.transactions.filter(tx => tx.date && tx.date.startsWith(monthPrefix));
      const income = monthTxs.filter(tx => tx.type === 'IN').reduce((acc, tx) => acc + tx.amount, 0);
      const expense = monthTxs.filter(tx => tx.type === 'OUT').reduce((acc, tx) => acc + tx.amount, 0);
      
      return {
        month: `${monthNumber}월`,
        income,
        expense
      };
    });
  }, [data, selectedYear]);

  const formatKRW = (value) => {
    return new Intl.NumberFormat('ko-KR', { style: 'currency', currency: 'KRW' }).format(value);
  };

  if (loading && !data) {
    return (
      <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', height: '80vh', gap: '10px' }}>
        <RefreshCw size={24} className="spin" style={{ animation: 'spin 1.5s linear infinite' }} />
        <span>데이터를 불러오는 중입니다...</span>
      </div>
    );
  }

  if (error) {
    return (
      <div style={{ padding: '20px', background: '#FEF2F2', border: '1px solid #FECACA', borderRadius: '12px', color: '#DC2626' }}>
        <h3>에러가 발생했습니다.</h3>
        <p>{error}</p>
        <button onClick={fetchDashboardData} className="btn-secondary" style={{ marginTop: '10px' }}>다시 시도</button>
      </div>
    );
  }

  const { totalBalance, monthlyIncome, monthlyExpense, recentTransactions, categoryStats } = data;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '30px' }}>
      {/* Print Only Report Header */}
      <div className="print-only-flex print-report-header">
        <div>
          <div className="print-report-subtitle">MoneyMan · 빌라 관리비 관리</div>
          <h2 className="print-report-title">월간 관리비 현황 대시보드</h2>
        </div>
        <div className="print-report-meta">
          <div><strong>출력 기준일:</strong> {getTodayString()}</div>
          <div><strong>추이 기준연도:</strong> {selectedYear}년</div>
        </div>
      </div>

      {/* Screen Header */}
      <div className="no-print" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '15px' }}>
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flexWrap: 'wrap' }}>
            <h2 style={{ fontSize: '1.8rem', fontWeight: 700, margin: 0 }}>대시보드</h2>
            <div style={{ 
              display: 'flex', 
              alignItems: 'center', 
              gap: '6px', 
              color: 'var(--text-muted)', 
              fontSize: '0.85rem', 
              backgroundColor: '#F1F5F9', 
              padding: '4px 10px', 
              borderRadius: '20px',
              border: '1px solid var(--border-color)'
            }}>
              <Calendar size={14} style={{ color: 'var(--color-primary)' }} />
              <span>{getTodayString()}</span>
            </div>
          </div>
          <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', marginTop: '6px' }}>빌라 관리비 계좌 현황을 실시간으로 확인합니다.</p>
        </div>
        <div className="no-print" style={{ display: 'flex', gap: '8px' }}>
          <button onClick={handlePrint} className="btn-secondary">
            <Printer size={16} /> PDF 출력 (A4)
          </button>
          <button onClick={() => { fetchDashboardData(); onDataChange(); }} className="btn-secondary">
            <RefreshCw size={16} /> 새로고침
          </button>
        </div>
      </div>

      {/* Quick Stats Cards */}
      <div className="dashboard-stats-grid" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '20px' }}>
        {/* Balance Card */}
        <div className="glass-panel print-stat-card" style={{ padding: '24px', display: 'flex', alignItems: 'center', gap: '20px', position: 'relative', overflow: 'hidden' }}>
          <div className="no-print" style={{ position: 'absolute', top: '-10px', right: '-10px', width: '80px', height: '80px', background: 'radial-gradient(circle, var(--color-primary-glow) 0%, transparent 70%)' }}></div>
          <div className="print-stat-icon" style={{ background: 'rgba(79, 70, 229, 0.1)', padding: '16px', borderRadius: '12px', color: 'var(--color-primary)' }}>
            <Wallet size={28} />
          </div>
          <div>
            <span style={{ fontSize: '0.85rem', color: 'var(--text-muted)', fontWeight: 500 }}>통장 잔액</span>
            <h3 style={{ fontSize: '1.6rem', fontWeight: 700, marginTop: '4px', letterSpacing: '-0.5px' }}>{formatKRW(totalBalance)}</h3>
          </div>
        </div>

        {/* Income Card */}
        <div className="glass-panel print-stat-card" style={{ padding: '24px', display: 'flex', alignItems: 'center', gap: '20px', position: 'relative', overflow: 'hidden' }}>
          <div className="no-print" style={{ position: 'absolute', top: '-10px', right: '-10px', width: '80px', height: '80px', background: 'radial-gradient(circle, var(--color-success-glow) 0%, transparent 70%)' }}></div>
          <div className="print-stat-icon" style={{ background: 'rgba(5, 150, 105, 0.1)', padding: '16px', borderRadius: '12px', color: 'var(--color-success)' }}>
            <TrendingUp size={28} />
          </div>
          <div>
            <span style={{ fontSize: '0.85rem', color: 'var(--text-muted)', fontWeight: 500 }}>이번 달 총 입금</span>
            <h3 style={{ fontSize: '1.6rem', fontWeight: 700, marginTop: '4px', color: '#059669', letterSpacing: '-0.5px' }}>{formatKRW(monthlyIncome)}</h3>
          </div>
        </div>

        {/* Expense Card */}
        <div className="glass-panel print-stat-card" style={{ padding: '24px', display: 'flex', alignItems: 'center', gap: '20px', position: 'relative', overflow: 'hidden' }}>
          <div className="no-print" style={{ position: 'absolute', top: '-10px', right: '-10px', width: '80px', height: '80px', background: 'radial-gradient(circle, var(--color-danger-glow) 0%, transparent 70%)' }}></div>
          <div className="print-stat-icon" style={{ background: 'rgba(220, 38, 38, 0.1)', padding: '16px', borderRadius: '12px', color: 'var(--color-danger)' }}>
            <TrendingDown size={28} />
          </div>
          <div>
            <span style={{ fontSize: '0.85rem', color: 'var(--text-muted)', fontWeight: 500 }}>이번 달 총 출금</span>
            <h3 style={{ fontSize: '1.6rem', fontWeight: 700, marginTop: '4px', color: '#DC2626', letterSpacing: '-0.5px' }}>{formatKRW(monthlyExpense)}</h3>
          </div>
        </div>
      </div>

      {/* Charts Grid */}
      <div className="dashboard-charts-grid">
        {/* Monthly Trend Area Chart */}
        <div className="glass-panel" style={{ padding: '24px', display: 'flex', flexDirection: 'column' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '20px', flexWrap: 'wrap', gap: '10px' }}>
            <h4 style={{ fontSize: '1.05rem', fontWeight: 600, margin: 0 }}>월별 입출금 추이</h4>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <span className="no-print" style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>연도 선택:</span>
              <select 
                className="print-plain-select"
                value={selectedYear} 
                onChange={(e) => setSelectedYear(Number(e.target.value))}
                style={{
                  backgroundColor: '#FFFFFF',
                  border: '1px solid var(--border-color)',
                  borderRadius: '6px',
                  color: 'var(--text-main)',
                  padding: '4px 8px',
                  fontSize: '0.85rem',
                  outline: 'none',
                  cursor: 'pointer'
                }}
              >
                {availableYears.map(year => (
                  <option key={year} value={year} style={{ backgroundColor: '#FFFFFF', color: '#0F172A' }}>
                    {year}년
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div className="print-chart-box" style={{ width: '100%', height: isPrinting ? '155px' : '300px', flex: isPrinting ? 'none' : 1 }}>
            {monthlyTrend.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={monthlyTrend} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                  <defs>
                    <linearGradient id="incomeGlow" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#059669" stopOpacity={0.25}/>
                      <stop offset="95%" stopColor="#059669" stopOpacity={0}/>
                    </linearGradient>
                    <linearGradient id="expenseGlow" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#DC2626" stopOpacity={0.25}/>
                      <stop offset="95%" stopColor="#DC2626" stopOpacity={0}/>
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                  <XAxis dataKey="month" stroke="var(--text-muted)" fontSize={11} tickLine={false} />
                  <YAxis stroke="var(--text-muted)" fontSize={11} tickLine={false} tickFormatter={(v) => v >= 10000 ? `${v / 10000}만` : v} />
                  <Tooltip 
                    contentStyle={{ backgroundColor: '#FFFFFF', borderColor: '#E2E8F0', borderRadius: '8px', color: '#0F172A', boxShadow: '0 4px 12px rgba(0,0,0,0.08)' }}
                    formatter={(value) => [formatKRW(value), '']}
                  />
                  <Legend verticalAlign="top" height={isPrinting ? 26 : 36} iconType="circle" />
                  <Area name="입금" type="monotone" dataKey="income" stroke="#059669" strokeWidth={2} fillOpacity={1} fill="url(#incomeGlow)" isAnimationActive={!isPrinting} />
                  <Area name="출금" type="monotone" dataKey="expense" stroke="#DC2626" strokeWidth={2} fillOpacity={1} fill="url(#expenseGlow)" isAnimationActive={!isPrinting} />
                </AreaChart>
              </ResponsiveContainer>
            ) : (
              <div style={{ display: 'flex', height: '100%', alignItems: 'center', justifyContent: 'center', color: 'var(--text-muted)' }}>
                추이 데이터가 충분하지 않습니다.
              </div>
            )}
          </div>
        </div>

        {/* Category Stats Pie Chart */}
        <div className="glass-panel" style={{ padding: '24px', display: 'flex', flexDirection: 'column' }}>
          <h4 style={{ fontSize: '1.05rem', fontWeight: 600, marginBottom: '20px' }}>이번 달 지출 분류</h4>
          <div className="print-pie-wrapper" style={{ width: '100%', height: isPrinting ? 'auto' : '300px', flex: isPrinting ? 'none' : 1, display: 'flex', flexDirection: 'column', justifyContent: 'center' }}>
            {categoryStats.length > 0 ? (
              <>
                <div className="print-pie-chart" style={{ height: isPrinting ? '105px' : '180px' }}>
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={categoryStats}
                        cx="50%"
                        cy="50%"
                        innerRadius={isPrinting ? 28 : 50}
                        outerRadius={isPrinting ? 46 : 75}
                        paddingAngle={3}
                        dataKey="value"
                        nameKey="category"
                        isAnimationActive={!isPrinting}
                      >
                        {categoryStats.map((entry, index) => (
                          <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} />
                        ))}
                      </Pie>
                      <Tooltip 
                        contentStyle={{ backgroundColor: '#FFFFFF', borderColor: '#E2E8F0', borderRadius: '8px', color: '#0F172A', boxShadow: '0 4px 12px rgba(0,0,0,0.08)' }}
                        formatter={(value) => [formatKRW(value), '']}
                      />
                    </PieChart>
                  </ResponsiveContainer>
                </div>
                {/* Legend list */}
                <div className="print-pie-legend" style={{ display: 'flex', flexDirection: 'column', gap: '8px', marginTop: '10px', overflowY: 'auto', maxHeight: '100px', paddingRight: '4px' }}>
                  {categoryStats.map((item, idx) => (
                    <div key={idx} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.85rem' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                        <span style={{ width: '8px', height: '8px', borderRadius: '50%', backgroundColor: COLORS[idx % COLORS.length] }}></span>
                        <span style={{ color: 'var(--text-muted)' }}>{item.category}</span>
                      </div>
                      <span style={{ fontWeight: 500 }}>{formatKRW(item.value)}</span>
                    </div>
                  ))}
                </div>
              </>
            ) : (
              <div style={{ display: 'flex', height: '100%', alignItems: 'center', justifyContent: 'center', color: 'var(--text-muted)', fontSize: '0.9rem', textAlign: 'center' }}>
                이번 달 지출(출금) 내역이<br />존재하지 않습니다.
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Recent Transactions List */}
      <div className="glass-panel" style={{ padding: '24px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '20px' }}>
          <h4 style={{ fontSize: '1.05rem', fontWeight: 600 }}>최근 입출금 거래 내역</h4>
        </div>
        <div style={{ overflowX: 'auto' }}>
          {recentTransactions.length > 0 ? (
            <table className="premium-table responsive-table">
              <thead>
                <tr>
                  <th>일자</th>
                  <th>구분</th>
                  <th>카테고리</th>
                  <th>적요/비고</th>
                  <th className="no-print" style={{ textAlign: 'center', width: '80px' }}>영수증</th>
                  <th style={{ textAlign: 'right' }}>금액</th>
                </tr>
              </thead>
              <tbody>
                {recentTransactions.map((tx) => (
                  <tr key={tx.id}>
                    <td data-label="일자" style={{ color: 'var(--text-muted)' }}>{tx.date}</td>
                    <td data-label="구분">
                      <span className={`badge ${tx.type === 'IN' ? 'badge-in' : 'badge-out'}`}>
                        {tx.type === 'IN' ? '입금' : '출금'}
                      </span>
                    </td>
                    <td data-label="카테고리" style={{ fontWeight: 500 }}>{tx.category}</td>
                    <td data-label="적요/비고" style={{ color: tx.description ? 'var(--text-main)' : 'var(--text-muted)', fontSize: '0.9rem' }}>
                      {tx.description || '-'}
                    </td>
                    <td className="no-print" data-label="영수증" style={{ textAlign: 'center' }}>
                      {tx.receipt_image ? (
                        <button 
                          onClick={() => setViewingReceiptUrl(tx.receipt_image)}
                          className="btn-secondary"
                          style={{ padding: '6px 10px', fontSize: '0.75rem', borderRadius: '6px', color: 'var(--color-primary)', gap: '4px' }}
                          title="영수증 보기"
                        >
                          <ImageIcon size={14} />
                          보기
                        </button>
                      ) : (
                        <span style={{ color: 'var(--text-muted)', fontSize: '0.8rem' }}>없음</span>
                      )}
                    </td>
                    <td data-label="금액" style={{ textAlign: 'right', fontWeight: 600, color: tx.type === 'IN' ? '#059669' : '#DC2626' }}>
                      {tx.type === 'IN' ? '+' : '-'}{formatKRW(tx.amount).replace('₩', '')}원
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <div style={{ padding: '40px 0', textAlign: 'center', color: 'var(--text-muted)' }}>
              등록된 거래 내역이 없습니다.
            </div>
          )}
        </div>
      </div>
      {/* 영수증 이미지 크게 보기 모달 */}
      {viewingReceiptUrl && (
        <div style={{
          position: 'fixed',
          top: 0, left: 0, right: 0, bottom: 0,
          backgroundColor: 'rgba(15, 23, 42, 0.6)',
          backdropFilter: 'blur(6px)',
          display: 'flex',
          justifyContent: 'center',
          alignItems: 'center',
          zIndex: 1100
        }}>
          <div className="glass-panel" style={{
            padding: '24px',
            backgroundColor: 'var(--bg-modal)',
            display: 'flex',
            flexDirection: 'column',
            gap: '15px',
            maxWidth: '90%',
            maxHeight: '90%',
            boxShadow: 'var(--shadow-modal)'
          }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ fontWeight: 600, color: 'var(--text-main)', fontSize: '1.05rem' }}>영수증 사진 확대 보기</span>
              <button onClick={() => setViewingReceiptUrl(null)} style={{ color: 'var(--text-muted)' }}><X size={20} /></button>
            </div>
            <div style={{ overflow: 'auto', display: 'flex', justifyContent: 'center' }}>
              <img 
                src={viewingReceiptUrl} 
                alt="Receipt Detail" 
                style={{ maxWidth: '100%', maxHeight: '70vh', borderRadius: '8px', objectFit: 'contain', border: '1px solid var(--border-color)' }} 
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default Dashboard;
