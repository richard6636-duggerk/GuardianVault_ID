pragma solidity ^0.8.24;

import { FHE, euint32, externalEuint32 } from "@fhevm/solidity/lib/FHE.sol";
import { ZamaEthereumConfig } from "@fhevm/solidity/config/ZamaConfig.sol";

contract CipherComplianceGuard is ZamaEthereumConfig {
    
    struct ComplianceData {
        string id;                     
        euint32 encryptedValue;        
        uint256 riskScore;             
        string geoFence;               
        address creator;               
        uint256 timestamp;             
        uint32 decryptedValue;         
        bool isCompliant;              
    }
    
    mapping(string => ComplianceData) public complianceData;
    string[] public complianceIds;
    
    event ComplianceDataCreated(string indexed id, address indexed creator);
    event ComplianceVerified(string indexed id, uint32 decryptedValue);
    
    constructor() ZamaEthereumConfig() {
    }
    
    function createComplianceData(
        string calldata id,
        externalEuint32 encryptedValue,
        bytes calldata inputProof,
        uint256 riskScore,
        string calldata geoFence
    ) external {
        require(bytes(complianceData[id].id).length == 0, "Compliance data already exists");
        require(FHE.isInitialized(FHE.fromExternal(encryptedValue, inputProof)), "Invalid encrypted input");
        
        complianceData[id] = ComplianceData({
            id: id,
            encryptedValue: FHE.fromExternal(encryptedValue, inputProof),
            riskScore: riskScore,
            geoFence: geoFence,
            creator: msg.sender,
            timestamp: block.timestamp,
            decryptedValue: 0,
            isCompliant: false
        });
        
        FHE.allowThis(complianceData[id].encryptedValue);
        FHE.makePubliclyDecryptable(complianceData[id].encryptedValue);
        
        complianceIds.push(id);
        emit ComplianceDataCreated(id, msg.sender);
    }
    
    function verifyCompliance(
        string calldata id, 
        bytes memory abiEncodedClearValue,
        bytes memory decryptionProof
    ) external {
        require(bytes(complianceData[id].id).length > 0, "Compliance data does not exist");
        require(!complianceData[id].isCompliant, "Data already verified");
        
        bytes32[] memory cts = new bytes32[](1);
        cts[0] = FHE.toBytes32(complianceData[id].encryptedValue);
        
        FHE.checkSignatures(cts, abiEncodedClearValue, decryptionProof);
        
        uint32 decodedValue = abi.decode(abiEncodedClearValue, (uint32));
        
        complianceData[id].decryptedValue = decodedValue;
        complianceData[id].isCompliant = true;
        
        emit ComplianceVerified(id, decodedValue);
    }
    
    function getEncryptedValue(string calldata id) external view returns (euint32) {
        require(bytes(complianceData[id].id).length > 0, "Compliance data does not exist");
        return complianceData[id].encryptedValue;
    }
    
    function getComplianceData(string calldata id) external view returns (
        uint256 riskScore,
        string memory geoFence,
        address creator,
        uint256 timestamp,
        bool isCompliant,
        uint32 decryptedValue
    ) {
        require(bytes(complianceData[id].id).length > 0, "Compliance data does not exist");
        ComplianceData storage data = complianceData[id];
        
        return (
            data.riskScore,
            data.geoFence,
            data.creator,
            data.timestamp,
            data.isCompliant,
            data.decryptedValue
        );
    }
    
    function getAllComplianceIds() external view returns (string[] memory) {
        return complianceIds;
    }
    
    function isAvailable() public pure returns (bool) {
        return true;
    }
}