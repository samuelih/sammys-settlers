import type { JSX } from 'react';

import { Panel } from '../../components';
import { type ValidationIssue } from '../validation';
import styles from '../../screens/MapEditorScreen.module.css';
import feedback from './MapFeedback.module.css';

export interface ValidationPanelProps {
  issues: ValidationIssue[];
  onIssueClick?: (issueIndex: number) => void;
  /** Show technical field paths and validator messages. Defaults to true. */
  advanced?: boolean;
}

/** Translate validator paths into practical instructions for map authors. */
export function issueGuidance(issue: ValidationIssue): { title: string; step: string } {
  const field = issue.field ?? '';
  const message = issue.message.toLowerCase();
  if (field === 'name') {
    return { title: 'Map name', step: 'Enter a name without commas, pipes, or malformed number prefixes.' };
  }
  if (field === 'description') {
    return { title: 'Description', step: 'Remove pipes and line breaks from the description.' };
  }
  if (field === 'playerCounts') {
    return {
      title: 'Player count',
      step: message.includes('only ')
        ? 'Add more land or reduce the supported player count to leave room for starting settlements.'
        : 'Choose at least one supported player count: 2, 3, 4, or 6.',
    };
  }
  if (field.startsWith('boardHeight') || field.startsWith('boardWidth')) {
    return { title: 'Board size', step: 'Choose a supported board size that contains all placed hexes.' };
  }
  if (field.startsWith('landAreas')) {
    return {
      title: 'Land areas',
      step: 'Check that areas start at 1, use consecutive numbers, and cover every hex exactly once.',
    };
  }
  if (field.startsWith('landHexes')) {
    if (field.includes('diceNum') || message.includes('dice') || message.includes('high-probability')) {
      return {
        title: 'Dice numbers',
        step: 'Assign resource hexes numbers from 2–12 except 7, and leave water and deserts unnumbered.',
      };
    }
    if (message.includes('resource mix')) {
      return { title: 'Resource mix', step: 'Add missing resource types to give players more options.' };
    }
    return {
      title: 'Terrain',
      step: 'Place land hexes inside the board and check their type and coordinates.',
    };
  }
  if (field.startsWith('ports')) {
    return { title: 'Trade ports', step: 'Place ports on coastal edges facing land.' };
  }
  if (field === 'robberHex') {
    return { title: 'Robber start', step: 'Set the robber on a land hex, usually a desert.' };
  }
  if (field === 'pirateHex') {
    return { title: 'Pirate start', step: 'Set the pirate on a water hex or leave it unset.' };
  }
  return { title: 'Map setting', step: issue.message };
}

/**
 * Live validation readout. Lists every {@link ValidationIssue} from
 * {@link validate} (errors first, then warnings) and shows a clear "valid" state
 * when there are no error-severity issues. Errors mean the Java
 * `CustomMapValidator` would reject the map; warnings are editor heuristics the
 * server does not enforce.
 */
export function ValidationPanel({ issues, onIssueClick, advanced = true }: ValidationPanelProps): JSX.Element {
  const errors = issues.filter((i) => i.severity === 'error');
  const warnings = issues.filter((i) => i.severity === 'warning');
  const ordered = [...errors, ...warnings];
  const hasErrors = errors.length > 0;

  const headerActions = (
    <span className={styles.statusReadout} data-testid="editor-validation-summary">
      {errors.length} error{errors.length === 1 ? '' : 's'}, {warnings.length} warning
      {warnings.length === 1 ? '' : 's'}
    </span>
  );

  return (
    <Panel title="Validation" headerActions={headerActions} data-testid="editor-validation">
      {!hasErrors && (
        <div className={styles.validOk} data-testid="editor-valid" role="status">
          <span aria-hidden="true">✓</span>
          <span>
            {advanced ? 'Valid — the server would accept this map' : 'Your map passes validation'}
            {warnings.length > 0 ? ` (with ${warnings.length} warning${warnings.length === 1 ? '' : 's'})` : ''}.
          </span>
        </div>
      )}
      {ordered.length > 0 && !advanced && (
        <p className={feedback.intro}>
          {hasErrors ? 'Fix the blocking items before exporting your map.' : 'These suggestions can improve playtesting.'}
        </p>
      )}
      {ordered.length > 0 && (
        <ul className={styles.validList} data-testid="editor-validation-list">
          {ordered.map((issue, i) => {
            const guidance = issueGuidance(issue);
            const content = (
              <>
                <span className={styles.issueBadge}>{issue.severity}</span>
                <span className={feedback.issueCopy}>
                  {!advanced && <strong>{guidance.title}</strong>}
                  {advanced ? issue.message : guidance.step}
                  {advanced && issue.field !== undefined && (
                    <>
                      {' '}
                      <span className={styles.issueField}>[{issue.field}]</span>
                    </>
                  )}
                </span>
              </>
            );
            return (
            <li
              key={`${issue.severity}-${issue.field ?? ''}-${i}`}
              data-testid={`editor-issue-${issue.severity}`}
              data-severity={issue.severity}
              className={`${styles.issue} ${issue.severity === 'error' ? styles.issueError : styles.issueWarning}`}
            >
              {onIssueClick ? (
                <button type="button" className={styles.issueButton}
                  onClick={() => onIssueClick(issues.indexOf(issue))}>
                  {content}
                </button>
              ) : <div className={styles.issueButton}>{content}</div>}
            </li>
            );
          })}
        </ul>
      )}
    </Panel>
  );
}

export default ValidationPanel;
