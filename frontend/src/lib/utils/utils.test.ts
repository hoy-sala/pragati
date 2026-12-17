import { describe, expect, it } from 'vitest';
import type { Student, User } from '#lib/types';
import { effectiveRole, hasRole } from '#lib/utils/roles';
import { typeColors, typeLabels } from '#lib/utils/questionUtils';
import {
	NAV_SECTIONS,
	allHrefs,
	bottomTabs,
	isNavActive,
	roleTitle,
	userDisplayName,
	userInitials,
	visibleSections
} from '#lib/utils/nav';

function staff(role: string): User {
	return {
		id: 'u1',
		school_id: 's1',
		email: 'u@example.com',
		name: 'Test User',
		role: role as User['role'],
		phone: '',
		is_active: true,
		created_at: '',
		updated_at: ''
	};
}

const student: Student = {
	id: 'st1',
	school_id: 's1',
	sats_number: '123456789',
	first_name: 'Asha',
	last_name: 'Rao',
	class_id: 'c1',
	academic_year_id: 'y1',
	is_active: true,
	created_at: '',
	updated_at: ''
};

describe('roles', () => {
	it('derives the effective role from staff or student shape', () => {
		expect(effectiveRole(null)).toBe('');
		expect(effectiveRole(staff('teacher'))).toBe('teacher');
		expect(effectiveRole(student)).toBe('student');
	});

	it('checks membership against the effective role', () => {
		expect(hasRole(staff('admin'), 'admin', 'principal')).toBe(true);
		expect(hasRole(student, 'teacher')).toBe(false);
		expect(hasRole(null, 'admin')).toBe(false);
	});
});

describe('questionUtils', () => {
	it('maps question types to labels and colors', () => {
		expect(typeLabels.mcq).toBe('MCQ');
		expect(typeLabels.true_false).toBe('T/F');
		expect(typeColors.short_answer).toContain('amber');
	});
});

describe('nav', () => {
	it('lists all nav hrefs and filters them by role', () => {
		const hrefs = allHrefs(NAV_SECTIONS);
		expect(hrefs).toContain('/marks');
		expect(hrefs).toContain('/reports');

		const studentHrefs = visibleSections('student').flatMap((s) => s.items.map((i) => i.href));
		expect(studentHrefs).toContain('/timetable');
		expect(studentHrefs).toContain('/reports');
		expect(studentHrefs).toContain('/birds');
		expect(studentHrefs).not.toContain('/settings');
		const parentHrefs = visibleSections('parent').flatMap((s) => s.items.map((i) => i.href));
		expect(parentHrefs).toEqual(['/timetable', '/reports', '/birds']);
	});

	it('uses longest-prefix matching for the active item', () => {
		expect(isNavActive('/marks', '/marks')).toBe(true);
		expect(isNavActive('/birds', '/birds/KN-01')).toBe(true);
		expect(isNavActive('/mentors', '/mentors/roster')).toBe(true);
		expect(isNavActive('/mentors', '/mentors/roster', '', ['/mentors', '/mentors/roster'])).toBe(false);
		expect(isNavActive('/students', '/reports')).toBe(false);
	});

	it('selects at most four mobile bottom tabs in priority order', () => {
		expect(bottomTabs('admin')).toEqual(
			expect.arrayContaining([expect.objectContaining({ href: '/home' })])
		);
		expect(bottomTabs('admin').length).toBeLessThanOrEqual(4);
		expect(bottomTabs('student').map((i) => i.href)).toEqual(['/reports', '/timetable', '/birds']);
	});

	it('formats display names, initials and role titles', () => {
		expect(userDisplayName(student)).toBe('Asha Rao');
		expect(userDisplayName(staff('principal'))).toBe('Test User');
		expect(userInitials('Asha Rao')).toBe('AR');
		expect(roleTitle('special_educator')).toBe('Special Educator');
	});
});
