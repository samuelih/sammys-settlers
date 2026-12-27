import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { type CustomMap } from '../mapSchema';
import { type ValidationIssue } from '../validation';
import { MapReadinessPanel } from './MapReadinessPanel';
import { ValidationPanel } from './ValidationPanel';

const blank: CustomMap = { name: '', playerCounts: [4], shuffle: false, landHexes: [] };
const issues: ValidationIssue[] = [
  { severity: 'warning', field: 'ports', message: 'no trade ports are defined' },
  { severity: 'error', field: 'name', message: 'missing required field "name"' },
  { severity: 'error', field: 'landHexes[0].diceNum', message: 'diceNum out of range' },
];

describe('Map feedback', () => {
  it('shows technical details by default and preserves original issue indexes after sorting', () => {
    const onIssueClick = vi.fn();
    render(<ValidationPanel issues={issues} onIssueClick={onIssueClick} />);
    const list = screen.getByTestId('editor-validation-list');
    expect(within(list).getAllByRole('button')[0]).toHaveTextContent('missing required field');
    fireEvent.click(within(list).getAllByRole('button')[0]);
    expect(onIssueClick).toHaveBeenCalledWith(1);
    expect(list).toHaveTextContent('landHexes[0].diceNum');
  });

  it('explains fixes in plain language and keeps warnings separate from blockers', () => {
    render(<ValidationPanel issues={issues} advanced={false} />);
    expect(screen.getByText('Fix the blocking items before exporting your map.')).toBeInTheDocument();
    expect(screen.getByText('Map name')).toBeInTheDocument();
    expect(screen.getByText('Dice numbers')).toBeInTheDocument();
    expect(screen.getByText('Trade ports')).toBeInTheDocument();
    expect(screen.queryByText(/landHexes\[0\]/)).not.toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it('prioritizes blocking fixes in the beginner readiness checklist', () => {
    render(<MapReadinessPanel map={blank} issues={issues} advanced={false} />);
    expect(screen.getByTestId('editor-readiness-score')).toHaveTextContent('Fix issues before exporting');
    expect(screen.getByText('Next steps')).toBeInTheDocument();
    expect(screen.getByText(/Enter a name without commas/)).toBeInTheDocument();
  });

  it('distinguishes optional improvements from validation failures', () => {
    render(<ValidationPanel issues={[issues[0]]} advanced={false} />);
    expect(screen.getByTestId('editor-valid')).toHaveTextContent('Your map passes validation');
    expect(screen.getByText('These suggestions can improve playtesting.')).toBeInTheDocument();
  });
});
