import { useState } from "react";
import type { DecisionAction } from "../types/actions";
import { zh } from "../i18n/zh";
import { simText } from "../i18n/simulation";
import { Dialog, Status } from "./ui";
import { aiText } from '../i18n/intelligence';
import type {DecisionAnalysis,AIValidationResult} from '../types/intelligence';
import {DecisionEngineeringView} from './DecisionEngineeringView';
export function ApprovalDialog({
  action,
  onCancel,
  onConfirm,
  busy=false,readOnly=false,
  analysis,validation,onReject,
}: {
  action: DecisionAction;
  onCancel: () => void;
  onConfirm: (operator: string) => void;
  busy?: boolean;
  readOnly?:boolean;
  analysis?:DecisionAnalysis;validation?:AIValidationResult;onReject?:()=>void;
}) {
  const [approved, setApproved] = useState(false),
    [operator, setOperator] = useState(simText.defaultOperator);
  return (
    <Dialog title={zh.ui.humanReview} onClose={busy?()=>{}:onCancel}>
      <h3>{action.description}</h3>
      <p>{action.reasoning}</p>
      {readOnly&&<p role="status">只读联调审阅：不创建审批凭证，不执行模拟操作。</p>}
      {analysis&&<><p>{analysis.eventDescription}</p><p>{analysis.situationSummary}</p><details><summary>{aiText.engineering.contextIdentity}</summary><DecisionEngineeringView analysis={analysis}/><ul>{analysis.unknowns.map((v,i)=><li key={i}>{v}</li>)}</ul><small>{validation?.snapshotVersion} · {validation?.contextHash} · {validation?.actionHash}</small></details></>}
      <h4>{simText.prerequisites}</h4>
      <ul className="prerequisite-list">
        {action.prerequisites.map((p) => (
          <li key={p.id}>
            <Status tone={p.satisfied ? "success" : "danger"}>
              {p.satisfied ? simText.satisfied : simText.missing}
            </Status>
            <span>
              {p.description}
              {!p.satisfied && (
                <small className="danger-text">{p.missingReason}</small>
              )}
            </span>
          </li>
        ))}
      </ul>
      <h4>{zh.ui.prerequisites}</h4>
      <ul>
        {action.assumptions.map((v) => (
          <li key={v}>{v}</li>
        ))}
      </ul>
      <h4>{zh.ui.risksTitle}</h4>
      <ul>
        {action.risks.map((v) => (
          <li key={v}>{v}</li>
        ))}
      </ul>
      <label className="form-field">
        <span>{simText.operator}</span>
        <input
          value={operator}
          disabled={readOnly}
          maxLength={80}
          onChange={(e) => setOperator(e.target.value)}
        />
        <small>{simText.operatorHint}</small>
      </label>
      <label className="approval-check">
        <input
          type="checkbox"
          checked={approved}
          disabled={readOnly}
          onChange={(e) => setApproved(e.target.checked)}
        />
        <span>{zh.ui.approvalText}</span>
      </label>
      <div className="modal-actions">
        {onReject&&<button className="button secondary" disabled={busy} onClick={onReject}>{aiText.engineering.reject}</button>}
        <button className="button secondary" onClick={onCancel} disabled={busy}>
          {zh.ui.cancel}
        </button>
        <button
          className="button primary"
          disabled={
            readOnly || busy || !approved ||
            !operator.trim() ||
            action.prerequisites.some((p) => !p.satisfied)
          }
          onClick={() => onConfirm(operator)}
        >
          {busy?aiText.applying:zh.ui.approve}
        </button>
      </div>
    </Dialog>
  );
}
