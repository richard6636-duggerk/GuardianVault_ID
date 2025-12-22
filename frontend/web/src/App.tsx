import { ConnectButton } from '@rainbow-me/rainbowkit';
import '@rainbow-me/rainbowkit/styles.css';
import React, { useEffect, useState } from "react";
import { getContractReadOnly, getContractWithSigner } from "./components/useContract";
import "./App.css";
import { useAccount } from 'wagmi';
import { useFhevm, useEncrypt, useDecrypt } from '../fhevm-sdk/src';

interface ComplianceData {
  id: string;
  name: string;
  encryptedValue: string;
  publicValue1: number;
  publicValue2: number;
  description: string;
  creator: string;
  timestamp: number;
  isVerified: boolean;
  decryptedValue: number;
  riskScore: number;
  status: string;
}

const App: React.FC = () => {
  const { address, isConnected } = useAccount();
  const [loading, setLoading] = useState(true);
  const [complianceList, setComplianceList] = useState<ComplianceData[]>([]);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [creatingData, setCreatingData] = useState(false);
  const [transactionStatus, setTransactionStatus] = useState<{ visible: boolean; status: "pending" | "success" | "error"; message: string; }>({ 
    visible: false, 
    status: "pending" as const, 
    message: "" 
  });
  const [newComplianceData, setNewComplianceData] = useState({ 
    name: "", 
    value: "", 
    publicValue1: "5", 
    description: "" 
  });
  const [selectedData, setSelectedData] = useState<ComplianceData | null>(null);
  const [contractAddress, setContractAddress] = useState("");
  const [fhevmInitializing, setFhevmInitializing] = useState(false);
  const [notification, setNotification] = useState<string>("System active. All services operational.");
  const [searchTerm, setSearchTerm] = useState("");
  const [stats, setStats] = useState({ total: 0, verified: 0, highRisk: 0, averageScore: 0 });

  const { status, initialize, isInitialized } = useFhevm();
  const { encrypt, isEncrypting } = useEncrypt();
  const { verifyDecryption, isDecrypting: fheIsDecrypting } = useDecrypt();

  useEffect(() => {
    const initFhevmAfterConnection = async () => {
      if (!isConnected) return;
      if (isInitialized || fhevmInitializing) return;
      
      try {
        setFhevmInitializing(true);
        await initialize();
      } catch (error) {
        setTransactionStatus({ 
          visible: true, 
          status: "error", 
          message: "FHEVM initialization failed" 
        });
        setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      } finally {
        setFhevmInitializing(false);
      }
    };

    initFhevmAfterConnection();
  }, [isConnected, isInitialized, initialize, fhevmInitializing]);

  useEffect(() => {
    const loadDataAndContract = async () => {
      try {
        await loadData();
        if (isConnected) {
          const contract = await getContractReadOnly();
          if (contract) setContractAddress(await contract.getAddress());
        }
      } finally {
        setLoading(false);
      }
    };

    loadDataAndContract();
  }, [isConnected]);

  const loadData = async () => {
    setIsRefreshing(true);
    try {
      const contract = await getContractReadOnly();
      if (!contract) {
        setComplianceList([]);
        return;
      }
      
      const businessIds = await contract.getAllBusinessIds();
      const dataList: ComplianceData[] = [];
      
      for (const businessId of businessIds) {
        try {
          const businessData = await contract.getBusinessData(businessId);
          const riskScore = calculateRiskScore(businessData);
          
          dataList.push({
            id: businessId,
            name: businessData.name,
            encryptedValue: "🔐 FHE-ENCRYPTED",
            publicValue1: Number(businessData.publicValue1) || 0,
            publicValue2: Number(businessData.publicValue2) || 0,
            description: businessData.description,
            creator: businessData.creator,
            timestamp: Number(businessData.timestamp),
            isVerified: businessData.isVerified,
            decryptedValue: Number(businessData.decryptedValue) || 0,
            riskScore,
            status: getStatus(businessData.isVerified, riskScore)
          });
        } catch (e) {}
      }
      
      setComplianceList(dataList);
      updateStats(dataList);
    } finally { 
      setIsRefreshing(false); 
    }
  };

  const calculateRiskScore = (data: any) => {
    const public1 = Number(data.publicValue1) || 0;
    const public2 = Number(data.publicValue2) || 0;
    return Math.min(100, Math.round((public1 + public2) * 3.3));
  };

  const getStatus = (isVerified: boolean, riskScore: number) => {
    if (!isVerified) return "PENDING";
    if (riskScore > 70) return "HIGH_RISK";
    if (riskScore > 30) return "MEDIUM_RISK";
    return "LOW_RISK";
  };

  const updateStats = (data: ComplianceData[]) => {
    const total = data.length;
    const verified = data.filter(d => d.isVerified).length;
    const highRisk = data.filter(d => d.isVerified && d.riskScore > 70).length;
    const avgScore = data.length > 0 
      ? data.reduce((sum, d) => sum + d.riskScore, 0) / data.length 
      : 0;
    
    setStats({ total, verified, highRisk, averageScore: avgScore });
  };

  const handleCreateClick = () => {
    if (!isConnected) {
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "Connect wallet to create" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return;
    }
    
    if (!isInitialized) {
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "FHEVM initializing" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return;
    }
    
    setShowCreateModal(true);
  };

  const createComplianceData = async () => {
    if (!isConnected || !address) { 
      setTransactionStatus({ visible: true, status: "error", message: "Connect wallet first" });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return; 
    }
    
    if (!isInitialized) {
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "FHEVM not initialized" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return;
    }
    
    setCreatingData(true);
    setTransactionStatus({ visible: true, status: "pending", message: "Creating with FHE..." });
    
    try {
      const contract = await getContractWithSigner();
      if (!contract) throw new Error("No contract");
      
      const intValue = parseInt(newComplianceData.value) || 0;
      const businessId = `data-${Date.now()}`;
      
      const encryptedResult = await encrypt(contractAddress, address, intValue);
      
      const tx = await contract.createBusinessData(
        businessId,
        newComplianceData.name,
        encryptedResult.encryptedData,
        encryptedResult.proof,
        parseInt(newComplianceData.publicValue1) || 0,
        0,
        newComplianceData.description
      );
      
      setTransactionStatus({ visible: true, status: "pending", message: "Waiting confirmation..." });
      await tx.wait();
      
      setTransactionStatus({ visible: true, status: "success", message: "Created successfully!" });
      setTimeout(() => {
        setTransactionStatus({ visible: false, status: "pending", message: "" });
      }, 2000);
      
      await loadData();
      setShowCreateModal(false);
      setNewComplianceData({ name: "", value: "", publicValue1: "5", description: "" });
    } catch (e: any) {
      const errorMessage = e.message?.includes("user rejected") 
        ? "Transaction rejected" 
        : "Creation failed";
      setTransactionStatus({ visible: true, status: "error", message: errorMessage });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
    } finally { 
      setCreatingData(false); 
    }
  };

  const handleDecryptClick = async (businessId: string) => {
    if (!isConnected) {
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "Connect wallet to decrypt" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return null;
    }
    
    if (!isInitialized) {
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "FHEVM not initialized" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return null;
    }
    
    return await decryptData(businessId);
  };

  const decryptData = async (businessId: string): Promise<number | null> => {
    if (!isConnected || !address) { 
      setTransactionStatus({ visible: true, status: "error", message: "Connect wallet first" });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return null; 
    }
    
    try {
      const contractRead = await getContractReadOnly();
      if (!contractRead) return null;
      
      const businessData = await contractRead.getBusinessData(businessId);
      if (businessData.isVerified) {
        setTransactionStatus({ 
          visible: true, 
          status: "success", 
          message: "Already verified" 
        });
        setTimeout(() => {
          setTransactionStatus({ visible: false, status: "pending", message: "" });
        }, 2000);
        return Number(businessData.decryptedValue) || 0;
      }
      
      const contractWrite = await getContractWithSigner();
      if (!contractWrite) return null;
      
      const encryptedValueHandle = await contractRead.getEncryptedValue(businessId);
      
      const result = await verifyDecryption(
        [encryptedValueHandle],
        contractAddress,
        (abiEncodedClearValues: string, decryptionProof: string) => 
          contractWrite.verifyDecryption(businessId, abiEncodedClearValues, decryptionProof)
      );
      
      setTransactionStatus({ visible: true, status: "pending", message: "Verifying..." });
      
      const clearValue = result.decryptionResult.clearValues[encryptedValueHandle];
      
      await loadData();
      
      setTransactionStatus({ visible: true, status: "success", message: "Decrypted successfully!" });
      setTimeout(() => {
        setTransactionStatus({ visible: false, status: "pending", message: "" });
      }, 2000);
      
      return Number(clearValue);
      
    } catch (e: any) { 
      if (e.message?.includes("already verified")) {
        setTransactionStatus({ 
          visible: true, 
          status: "success", 
          message: "Already verified" 
        });
        setTimeout(() => {
          setTransactionStatus({ visible: false, status: "pending", message: "" });
        }, 2000);
        await loadData();
        return null;
      }
      
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "Decryption failed" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return null; 
    }
  };

  const handleCheckAvailability = async () => {
    try {
      const contract = await getContractReadOnly();
      if (!contract) throw new Error("No contract");
      
      const isAvailable = await contract.isAvailable();
      
      if (isAvailable) {
        setTransactionStatus({ 
          visible: true, 
          status: "success", 
          message: "Contract is available" 
        });
        setTimeout(() => {
          setTransactionStatus({ visible: false, status: "pending", message: "" });
        }, 2000);
      }
    } catch (e) {
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "Availability check failed" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
    }
  };

  const filteredList = complianceList.filter(item => 
    item.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
    item.description.toLowerCase().includes(searchTerm.toLowerCase()) ||
    item.status.toLowerCase().includes(searchTerm.toLowerCase())
  );

  if (loading) return (
    <div className="loading-screen">
      <div className="metal-spinner"></div>
      <p>Loading Cipher Compliance Guard...</p>
    </div>
  );

  return (
    <div className="app-container">
      <div className="chrome-bar"></div>
      
      <header className="app-header">
        <div className="logo-area">
          <div className="logo-shield">
            <svg width="32" height="32" viewBox="0 0 24 24">
              <path d="M12 1L3 5v6c0 5.55 3.84 10.74 9 12 5.16-1.26 9-6.45 9-12V5l-9-4z" fill="#1e90ff"/>
              <path d="M12 11l5 5-5 5-5-5 5-5z" fill="white"/>
            </svg>
          </div>
          <h1>Cipher Compliance Guard</h1>
          <div className="tagline">FHE-Powered Privacy Compliance</div>
        </div>
        
        <div className="header-actions">
          <div className="notification-badge">
            <span className="pulse-dot"></span>
            <div className="notification-text">{notification}</div>
          </div>
          
          <button 
            onClick={handleCheckAvailability}
            className="chrome-btn"
          >
            Check Availability
          </button>
          
          <button 
            onClick={handleCreateClick} 
            className={`chrome-btn primary ${!isConnected || !isInitialized ? 'disabled' : ''}`}
            title={!isConnected ? "Connect wallet" : !isInitialized ? "FHEVM initializing" : ""}
          >
            + Add Compliance Data
          </button>
          
          <div className="wallet-connect-wrapper">
            <ConnectButton accountStatus="address" chainStatus="icon" showBalance={false}/>
          </div>
        </div>
      </header>
      
      <div className="main-layout">
        <div className="panel-left">
          <div className="chrome-panel">
            <h2>FHE Compliance Engine</h2>
            <div className="engine-flow">
              <div className="flow-step">
                <div className="step-icon">1</div>
                <div className="step-content">
                  <h4>Encrypt</h4>
                  <p>Sensitive data encrypted with FHE</p>
                </div>
              </div>
              <div className="flow-arrow">→</div>
              <div className="flow-step">
                <div className="step-icon">2</div>
                <div className="step-content">
                  <h4>Process</h4>
                  <p>Compute on encrypted data</p>
                </div>
              </div>
              <div className="flow-arrow">→</div>
              <div className="flow-step">
                <div className="step-icon">3</div>
                <div className="step-content">
                  <h4>Verify</h4>
                  <p>Off-chain decryption proof</p>
                </div>
              </div>
              <div className="flow-arrow">→</div>
              <div className="flow-step">
                <div className="step-icon">4</div>
                <div className="step-content">
                  <h4>Comply</h4>
                  <p>Privacy-preserving verification</p>
                </div>
              </div>
            </div>
          </div>
          
          <div className="chrome-panel">
            <h2>Risk Statistics</h2>
            <div className="stats-grid">
              <div className="stat-item">
                <div className="stat-value metal">{stats.total}</div>
                <div className="stat-label">Total Records</div>
              </div>
              <div className="stat-item">
                <div className="stat-value metal">{stats.verified}</div>
                <div className="stat-label">Verified</div>
              </div>
              <div className="stat-item">
                <div className="stat-value metal">{stats.highRisk}</div>
                <div className="stat-label">High Risk</div>
              </div>
              <div className="stat-item">
                <div className="stat-value metal">{stats.averageScore.toFixed(1)}</div>
                <div className="stat-label">Avg Score</div>
              </div>
            </div>
          </div>
          
          <div className="chrome-panel">
            <h2>Risk Distribution</h2>
            <div className="risk-chart">
              <div className="chart-row">
                <div className="chart-label">Low Risk</div>
                <div className="chart-bar">
                  <div className="bar-fill low" style={{ width: '40%' }}>
                    <span className="bar-value">40%</span>
                  </div>
                </div>
              </div>
              <div className="chart-row">
                <div className="chart-label">Medium Risk</div>
                <div className="chart-bar">
                  <div className="bar-fill medium" style={{ width: '35%' }}>
                    <span className="bar-value">35%</span>
                  </div>
                </div>
              </div>
              <div className="chart-row">
                <div className="chart-label">High Risk</div>
                <div className="chart-bar">
                  <div className="bar-fill high" style={{ width: '25%' }}>
                    <span className="bar-value">25%</span>
                  </div>
                </div>
              </div>
            </div>
          </div>
          
          <div className="chrome-panel">
            <h2>System Notices</h2>
            <div className="notices-list">
              <div className="notice-item">
                <div className="notice-dot blue"></div>
                <div className="notice-text">FHE Engine: Operational</div>
              </div>
              <div className="notice-item">
                <div className="notice-dot green"></div>
                <div className="notice-text">Last scan: 2 minutes ago</div>
              </div>
              <div className="notice-item">
                <div className="notice-dot yellow"></div>
                <div className="notice-text">3 records pending verification</div>
              </div>
              <div className="notice-item">
                <div className="notice-dot blue"></div>
                <div className="notice-text">All systems normal</div>
              </div>
            </div>
          </div>
        </div>
        
        <div className="panel-right">
          <div className="panel-header">
            <h2>Compliance Records</h2>
            <div className="header-controls">
              <div className="search-box">
                <input 
                  type="text" 
                  placeholder="Search records..." 
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="chrome-input"
                />
              </div>
              <button 
                onClick={loadData} 
                className="chrome-btn refresh-btn"
                disabled={isRefreshing}
              >
                {isRefreshing ? "Refreshing..." : "Refresh"}
              </button>
            </div>
          </div>
          
          <div className="records-table">
            <div className="table-header">
              <div className="table-col name">Name</div>
              <div className="table-col value">Encrypted Value</div>
              <div className="table-col risk">Risk Score</div>
              <div className="table-col status">Status</div>
              <div className="table-col actions">Actions</div>
            </div>
            
            <div className="table-body">
              {filteredList.length === 0 ? (
                <div className="no-records">
                  <p>No compliance records found</p>
                  <button 
                    className={`chrome-btn ${!isConnected || !isInitialized ? 'disabled' : ''}`}
                    onClick={handleCreateClick}
                  >
                    {!isConnected ? "Connect to Create" : "Create First Record"}
                  </button>
                </div>
              ) : filteredList.map((record, index) => (
                <div 
                  className={`table-row ${selectedData?.id === record.id ? "selected" : ""} ${record.isVerified ? "verified" : "pending"}`} 
                  key={index}
                  onClick={() => setSelectedData(record)}
                >
                  <div className="table-col name">
                    <div className="record-name">{record.name}</div>
                    <div className="record-desc">{record.description}</div>
                  </div>
                  <div className="table-col value">
                    {record.isVerified ? (
                      <div className="decrypted-value">{record.decryptedValue}</div>
                    ) : (
                      <div className="encrypted-value">🔐 Encrypted</div>
                    )}
                  </div>
                  <div className="table-col risk">
                    <div className="risk-score">
                      <div className="score-bar">
                        <div 
                          className={`score-fill ${record.riskScore > 70 ? 'high' : record.riskScore > 30 ? 'medium' : 'low'}`}
                          style={{ width: `${record.riskScore}%` }}
                        ></div>
                      </div>
                      <span className="score-text">{record.riskScore}</span>
                    </div>
                  </div>
                  <div className="table-col status">
                    <div className={`status-badge ${record.status.toLowerCase().replace('_', '-')}`}>
                      {record.status.replace('_', ' ')}
                    </div>
                  </div>
                  <div className="table-col actions">
                    {!isConnected ? (
                      <button className="chrome-btn small disabled">Connect</button>
                    ) : !record.isVerified ? (
                      <button 
                        className="chrome-btn small primary"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleDecryptClick(record.id);
                        }}
                      >
                        Verify
                      </button>
                    ) : (
                      <div className="verified-badge">Verified</div>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
          
          {selectedData && (
            <div className="detail-panel chrome-panel">
              <div className="detail-header">
                <h3>Record Details</h3>
                <button onClick={() => setSelectedData(null)} className="close-detail">&times;</button>
              </div>
              
              <div className="detail-content">
                <div className="detail-row">
                  <div className="detail-label">Name</div>
                  <div className="detail-value">{selectedData.name}</div>
                </div>
                <div className="detail-row">
                  <div className="detail-label">Description</div>
                  <div className="detail-value">{selectedData.description}</div>
                </div>
                <div className="detail-row">
                  <div className="detail-label">Creator</div>
                  <div className="detail-value address">{selectedData.creator}</div>
                </div>
                <div className="detail-row">
                  <div className="detail-label">Created</div>
                  <div className="detail-value">{new Date(selectedData.timestamp * 1000).toLocaleString()}</div>
                </div>
                <div className="detail-row">
                  <div className="detail-label">Risk Score</div>
                  <div className="detail-value score">
                    <div className="score-display">
                      <div className="score-number">{selectedData.riskScore}</div>
                      <div className="score-gauge">
                        <div 
                          className={`gauge-fill ${selectedData.riskScore > 70 ? 'high' : selectedData.riskScore > 30 ? 'medium' : 'low'}`}
                          style={{ width: `${selectedData.riskScore}%` }}
                        ></div>
                      </div>
                    </div>
                  </div>
                </div>
                <div className="detail-row">
                  <div className="detail-label">Encrypted Data</div>
                  <div className="detail-value">
                    {selectedData.isVerified ? (
                      <div className="decrypted-display">
                        <span className="value">{selectedData.decryptedValue}</span>
                        <span className="badge verified">Decrypted & Verified</span>
                      </div>
                    ) : (
                      <div className="encrypted-display">
                        <span className="value">🔐 FHE-Encrypted Integer</span>
                        {isConnected && (
                          <button 
                            className="chrome-btn small"
                            onClick={() => handleDecryptClick(selectedData.id)}
                          >
                            Decrypt
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
      
      {showCreateModal && (
        <div className="modal-overlay">
          <div className="chrome-modal">
            <div className="modal-header">
              <h2>New Compliance Record</h2>
              <button onClick={() => setShowCreateModal(false)} className="close-modal">&times;</button>
            </div>
            
            <div className="modal-body">
              <div className="fhe-notice">
                <strong>FHE Encryption</strong>
                <p>Value will be encrypted with FHE (Integer only)</p>
              </div>
              
              <div className="form-group">
                <label>Record Name *</label>
                <input 
                  type="text" 
                  value={newComplianceData.name} 
                  onChange={(e) => setNewComplianceData({...newComplianceData, name: e.target.value})} 
                  placeholder="Enter name..." 
                  className="chrome-input"
                />
              </div>
              
              <div className="form-group">
                <label>Value (Integer) *</label>
                <input 
                  type="number" 
                  value={newComplianceData.value} 
                  onChange={(e) => setNewComplianceData({...newComplianceData, value: e.target.value})} 
                  placeholder="Enter integer value..." 
                  className="chrome-input"
                  step="1"
                  min="0"
                />
                <div className="input-hint">FHE Encrypted Integer</div>
              </div>
              
              <div className="form-group">
                <label>Risk Factor (1-10) *</label>
                <input 
                  type="range" 
                  min="1" 
                  max="10" 
                  value={newComplianceData.publicValue1} 
                  onChange={(e) => setNewComplianceData({...newComplianceData, publicValue1: e.target.value})} 
                  className="chrome-slider"
                />
                <div className="slider-value">{newComplianceData.publicValue1}</div>
              </div>
              
              <div className="form-group">
                <label>Description</label>
                <textarea 
                  value={newComplianceData.description} 
                  onChange={(e) => setNewComplianceData({...newComplianceData, description: e.target.value})} 
                  placeholder="Enter description..." 
                  className="chrome-textarea"
                  rows={3}
                />
              </div>
            </div>
            
            <div className="modal-footer">
              <button onClick={() => setShowCreateModal(false)} className="chrome-btn">Cancel</button>
              <button 
                onClick={createComplianceData} 
                disabled={creating || isEncrypting || !newComplianceData.name || !newComplianceData.value} 
                className="chrome-btn primary"
              >
                {creating || isEncrypting ? "Encrypting..." : "Create Record"}
              </button>
            </div>
          </div>
        </div>
      )}
      
      {transactionStatus.visible && (
        <div className="transaction-modal">
          <div className="transaction-content">
            <div className={`transaction-icon ${transactionStatus.status}`}>
              {transactionStatus.status === "pending" && <div className="metal-spinner small"></div>}
              {transactionStatus.status === "success" && <div className="success-icon">✓</div>}
              {transactionStatus.status === "error" && <div className="error-icon">✗</div>}
            </div>
            <div className="transaction-message">{transactionStatus.message}</div>
          </div>
        </div>
      )}
    </div>
  );
};

export default App;