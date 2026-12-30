/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import type { ReactNode } from 'react';

import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { BioFigureNodeView, pinchWidth } from './bio-figure-node-view';

import type { NodeViewProps } from '@tiptap/react';

vi.mock('@tiptap/react', () => ({
  NodeViewWrapper: ({ children, ...props }: { children?: ReactNode }) => (
    <figure {...props}>{children}</figure>
  ),
}));

const makeProps = (
  overrides?: Partial<{ attrs: Record<string, unknown>; isEditable: boolean }>
): NodeViewProps =>
  ({
    node: {
      attrs: {
        src: 'https://cdn.example/x.webp',
        alt: 'x',
        width: 50,
        float: 'left',
        title: 'T',
        subtitle: null,
        attribution: 'A',
        ...overrides?.attrs,
      },
    },
    updateAttributes: vi.fn(),
    deleteNode: vi.fn(),
    selected: true,
    editor: { isEditable: overrides?.isEditable ?? true } as unknown as NodeViewProps['editor'],
  }) as unknown as NodeViewProps;

// happy-dom has no layout: stub the wrapper's parent bounding rect to a fixed
// 100px-wide box so pointer deltas map 1px == 1% during resize math.
// `HTMLElement.prototype` is one object under every spec file a worker runs,
// so the stand-in is a spy, and it is taken off after each test.
const stubParentRect = (): void => {
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({
    width: 100,
    height: 100,
    top: 0,
    left: 0,
    right: 100,
    bottom: 100,
    x: 0,
    y: 0,
    toJSON: () => ({}),
  });
};

// jsdom has no PointerEvent constructor, so fireEvent.pointer* would drop
// clientX/pointerId — back it with MouseEvent, which jsdom implements fully.
class MockPointerEvent extends MouseEvent {
  readonly pointerId: number;

  constructor(type: string, init: PointerEventInit = {}) {
    super(type, init);
    this.pointerId = init.pointerId ?? 0;
  }
}

describe('BioFigureNodeView', () => {
  beforeAll(() => {
    globalThis.PointerEvent = MockPointerEvent as typeof PointerEvent;
    // jsdom lacks the pointer-capture API entirely — stub it.
    HTMLElement.prototype.setPointerCapture = vi.fn();
    HTMLElement.prototype.releasePointerCapture = vi.fn();
    HTMLElement.prototype.hasPointerCapture = vi.fn(() => false);
  });

  beforeEach(() => {
    stubParentRect();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('renders the image and caption lines', () => {
    render(<BioFigureNodeView {...makeProps()} />);
    expect(screen.getByText('A')).toBeInTheDocument();
  });

  it('renders the image with its alt text', () => {
    render(<BioFigureNodeView {...makeProps()} />);
    expect(screen.getByAltText('x')).toBeInTheDocument();
  });

  it('gives the image the site black border', () => {
    render(<BioFigureNodeView {...makeProps()} />);
    expect(screen.getByAltText('x')).toHaveClass('border-2', 'border-black');
  });

  it('renders the subtitle line when set', () => {
    render(<BioFigureNodeView {...makeProps({ attrs: { subtitle: 'S' } })} />);
    expect(screen.getByText('S')).toBeInTheDocument();
  });

  it('omits the caption entirely when no caption fields are set', () => {
    const props = makeProps({ attrs: { title: null, subtitle: null, attribution: null } });
    const { container } = render(<BioFigureNodeView {...props} />);
    expect(container.querySelector('figcaption')).not.toBeInTheDocument();
  });

  it('keeps the caption at the fixed 11px floor', () => {
    const { container } = render(<BioFigureNodeView {...makeProps()} />);
    expect(container.querySelector('figcaption')).toHaveClass('text-[11px]');
  });

  it('applies the float class to the wrapper', () => {
    render(<BioFigureNodeView {...makeProps()} />);
    expect(screen.getByRole('figure')).toHaveClass('bio-figure--left');
  });

  it('sets the wrapper width from the width attribute', () => {
    render(<BioFigureNodeView {...makeProps()} />);
    expect(screen.getByRole('figure')).toHaveStyle({ width: '50%' });
  });

  it('deletes the node from the X overlay', async () => {
    const props = makeProps();
    render(<BioFigureNodeView {...props} />);
    await userEvent.click(screen.getByRole('button', { name: 'Remove image' }));
    expect(props.deleteNode).toHaveBeenCalled();
  });

  it('updates float from the toggle group', async () => {
    const props = makeProps();
    render(<BioFigureNodeView {...props} />);
    await userEvent.click(screen.getByRole('button', { name: 'Float right' }));
    expect(props.updateAttributes).toHaveBeenCalledWith({ float: 'right' });
  });

  it('centers the figure from the toggle group', async () => {
    const props = makeProps();
    render(<BioFigureNodeView {...props} />);
    await userEvent.click(screen.getByRole('button', { name: 'Center image' }));
    expect(props.updateAttributes).toHaveBeenCalledWith({ float: 'none' });
  });

  it('marks the active float toggle as pressed', () => {
    render(<BioFigureNodeView {...makeProps()} />);
    expect(screen.getByRole('button', { name: 'Float left' })).toHaveAttribute(
      'aria-pressed',
      'true'
    );
  });

  it('marks inactive float toggles as unpressed', () => {
    render(<BioFigureNodeView {...makeProps()} />);
    expect(screen.getByRole('button', { name: 'Float right' })).toHaveAttribute(
      'aria-pressed',
      'false'
    );
  });

  it('exposes the current width on the resize handle', () => {
    render(<BioFigureNodeView {...makeProps()} />);
    expect(screen.getByRole('slider', { name: 'Resize image' })).toHaveAttribute(
      'aria-valuenow',
      '50'
    );
  });

  it('grows width with the keyboard on the resize handle', async () => {
    const props = makeProps();
    render(<BioFigureNodeView {...props} />);
    screen.getByRole('slider', { name: 'Resize image' }).focus();
    await userEvent.keyboard('{ArrowRight}');
    expect(props.updateAttributes).toHaveBeenCalledWith({ width: 55 });
  });

  it('shrinks width with the keyboard on the resize handle', async () => {
    const props = makeProps();
    render(<BioFigureNodeView {...props} />);
    screen.getByRole('slider', { name: 'Resize image' }).focus();
    await userEvent.keyboard('{ArrowLeft}');
    expect(props.updateAttributes).toHaveBeenCalledWith({ width: 45 });
  });

  it('clamps keyboard resize to the 100 percent ceiling', async () => {
    const props = makeProps({ attrs: { width: 98 } });
    render(<BioFigureNodeView {...props} />);
    screen.getByRole('slider', { name: 'Resize image' }).focus();
    await userEvent.keyboard('{ArrowRight}');
    expect(props.updateAttributes).toHaveBeenCalledWith({ width: 100 });
  });

  it('jumps to the minimum width with the Home key', async () => {
    const props = makeProps();
    render(<BioFigureNodeView {...props} />);
    screen.getByRole('slider', { name: 'Resize image' }).focus();
    await userEvent.keyboard('{Home}');
    expect(props.updateAttributes).toHaveBeenCalledWith({ width: 20 });
  });

  it('jumps to the maximum width with the End key', async () => {
    const props = makeProps();
    render(<BioFigureNodeView {...props} />);
    screen.getByRole('slider', { name: 'Resize image' }).focus();
    await userEvent.keyboard('{End}');
    expect(props.updateAttributes).toHaveBeenCalledWith({ width: 100 });
  });

  it('ignores unrelated keys on the resize handle', async () => {
    const props = makeProps();
    render(<BioFigureNodeView {...props} />);
    screen.getByRole('slider', { name: 'Resize image' }).focus();
    await userEvent.keyboard('{ArrowUp}');
    expect(props.updateAttributes).not.toHaveBeenCalled();
  });

  it('resizes with pointer drag against the parent width', () => {
    const props = makeProps();
    render(<BioFigureNodeView {...props} />);
    const handle = screen.getByRole('slider', { name: 'Resize image' });
    fireEvent.pointerDown(handle, { clientX: 100, pointerId: 1 });
    fireEvent.pointerMove(handle, { clientX: 110, pointerId: 1 });
    expect(props.updateAttributes).toHaveBeenLastCalledWith({ width: 60 });
  });

  it('clamps pointer resize to the 20 percent floor', () => {
    const props = makeProps({ attrs: { width: 22 } });
    render(<BioFigureNodeView {...props} />);
    const handle = screen.getByRole('slider', { name: 'Resize image' });
    fireEvent.pointerDown(handle, { clientX: 400, pointerId: 1 });
    fireEvent.pointerMove(handle, { clientX: 0, pointerId: 1 });
    expect(props.updateAttributes).toHaveBeenLastCalledWith({ width: 20 });
  });

  it('ignores pointer moves before a drag starts', () => {
    const props = makeProps();
    render(<BioFigureNodeView {...props} />);
    const handle = screen.getByRole('slider', { name: 'Resize image' });
    fireEvent.pointerMove(handle, { clientX: 300, pointerId: 1 });
    expect(props.updateAttributes).not.toHaveBeenCalled();
  });

  it('stops resizing after a cancelled pointer drag', () => {
    const props = makeProps();
    render(<BioFigureNodeView {...props} />);
    const handle = screen.getByRole('slider', { name: 'Resize image' });
    fireEvent.pointerDown(handle, { clientX: 100, pointerId: 1 });
    fireEvent.pointerCancel(handle, { pointerId: 1 });
    fireEvent.pointerMove(handle, { clientX: 300, pointerId: 1 });
    expect(props.updateAttributes).not.toHaveBeenCalled();
  });

  it('stops resizing after the pointer is released', () => {
    const props = makeProps();
    render(<BioFigureNodeView {...props} />);
    const handle = screen.getByRole('slider', { name: 'Resize image' });
    fireEvent.pointerDown(handle, { clientX: 100, pointerId: 1 });
    fireEvent.pointerUp(handle, { pointerId: 1 });
    fireEvent.pointerMove(handle, { clientX: 300, pointerId: 1 });
    expect(props.updateAttributes).not.toHaveBeenCalled();
  });

  it('marks the image container as the ProseMirror drag handle', () => {
    const { container } = render(<BioFigureNodeView {...makeProps()} />);
    expect(container.querySelector('[data-drag-handle]')).toBeInTheDocument();
  });

  it('applies float-left, shape-outside, and mr-3 to the wrapper when float is left', () => {
    render(<BioFigureNodeView {...makeProps()} />);
    const figure = screen.getByRole('figure');
    expect(figure).toHaveClass('float-left');
    expect(figure.className).toContain('[shape-outside:margin-box]');
    expect(figure).toHaveClass('mr-3');
  });

  it('renders a resize handle at each of the four corners', () => {
    const { container } = render(<BioFigureNodeView {...makeProps()} />);
    expect(container.querySelectorAll('[data-resize-corner]')).toHaveLength(4);
  });

  it('widens the figure when the top-right handle is dragged outward', () => {
    const props = makeProps();
    const { container } = render(<BioFigureNodeView {...props} />);
    const handle = container.querySelector('[data-resize-corner="tr"]');
    if (!handle) throw new Error('top-right handle not rendered');
    fireEvent.pointerDown(handle, { clientX: 100, pointerId: 1 });
    fireEvent.pointerMove(handle, { clientX: 130, pointerId: 1 });
    expect(props.updateAttributes).toHaveBeenLastCalledWith({ width: 80 });
  });

  it('widens the figure when the bottom-left handle is dragged outward', () => {
    const props = makeProps();
    const { container } = render(<BioFigureNodeView {...props} />);
    const handle = container.querySelector('[data-resize-corner="bl"]');
    if (!handle) throw new Error('bottom-left handle not rendered');
    fireEvent.pointerDown(handle, { clientX: 100, pointerId: 1 });
    fireEvent.pointerMove(handle, { clientX: 80, pointerId: 1 });
    expect(props.updateAttributes).toHaveBeenLastCalledWith({ width: 70 });
  });

  it('resizes the figure with a two-finger pinch on the image', () => {
    const props = makeProps();
    const { container } = render(<BioFigureNodeView {...props} />);
    const image = container.querySelector('[data-drag-handle]');
    if (!image) throw new Error('image container not rendered');
    fireEvent.pointerDown(image, { pointerId: 1, clientX: 0, clientY: 0 });
    fireEvent.pointerDown(image, { pointerId: 2, clientX: 100, clientY: 0 });
    fireEvent.pointerMove(image, { pointerId: 2, clientX: 200, clientY: 0 });
    expect(props.updateAttributes).toHaveBeenLastCalledWith({ width: 100 });
  });

  it('ignores a single-pointer move on the image so a drag never pinches', () => {
    const props = makeProps();
    const { container } = render(<BioFigureNodeView {...props} />);
    const image = container.querySelector('[data-drag-handle]');
    if (!image) throw new Error('image container not rendered');
    fireEvent.pointerDown(image, { pointerId: 1, clientX: 0, clientY: 0 });
    fireEvent.pointerMove(image, { pointerId: 1, clientX: 200, clientY: 0 });
    expect(props.updateAttributes).not.toHaveBeenCalled();
  });

  describe('edit attribution', () => {
    it('shows an edit-attribution button when editor is editable', () => {
      render(<BioFigureNodeView {...makeProps()} />);
      expect(screen.getByRole('button', { name: 'Edit attribution' })).toBeInTheDocument();
    });

    it('committing a typed value calls updateAttributes with the new attribution', async () => {
      const props = makeProps();
      render(<BioFigureNodeView {...props} />);
      await userEvent.click(screen.getByRole('button', { name: 'Edit attribution' }));
      const input = screen.getByRole('textbox', { name: 'Attribution' });
      await userEvent.clear(input);
      await userEvent.type(input, 'Credit');
      await userEvent.keyboard('{Enter}');
      expect(props.updateAttributes).toHaveBeenCalledWith({ attribution: 'Credit' });
    });

    it('committing an empty value calls updateAttributes with null', async () => {
      const props = makeProps();
      render(<BioFigureNodeView {...props} />);
      await userEvent.click(screen.getByRole('button', { name: 'Edit attribution' }));
      const input = screen.getByRole('textbox', { name: 'Attribution' });
      await userEvent.clear(input);
      await userEvent.keyboard('{Enter}');
      expect(props.updateAttributes).toHaveBeenCalledWith({ attribution: null });
    });

    it('pressing Escape cancels editing without calling updateAttributes', async () => {
      const props = makeProps();
      render(<BioFigureNodeView {...props} />);
      await userEvent.click(screen.getByRole('button', { name: 'Edit attribution' }));
      expect(screen.getByRole('textbox', { name: 'Attribution' })).toBeInTheDocument();
      await userEvent.keyboard('{Escape}');
      expect(props.updateAttributes).not.toHaveBeenCalled();
      expect(screen.getByRole('button', { name: 'Edit attribution' })).toBeInTheDocument();
    });

    it('blurring the input commits the typed value', async () => {
      const props = makeProps();
      render(<BioFigureNodeView {...props} />);
      await userEvent.click(screen.getByRole('button', { name: 'Edit attribution' }));
      const input = screen.getByRole('textbox', { name: 'Attribution' });
      await userEvent.clear(input);
      await userEvent.type(input, 'Blur credit');
      fireEvent.blur(input);
      expect(props.updateAttributes).toHaveBeenCalledWith({ attribution: 'Blur credit' });
    });

    it('does not render the edit button when editor is not editable', () => {
      render(<BioFigureNodeView {...makeProps({ isEditable: false })} />);
      expect(screen.queryByRole('button', { name: 'Edit attribution' })).not.toBeInTheDocument();
      expect(screen.getByText('A')).toBeInTheDocument();
    });
  });
});

describe('pinchWidth', () => {
  it('doubles the width when the fingers move twice as far apart', () => {
    expect(pinchWidth(50, 100, 200)).toBe(100);
  });

  it('halves the width when the fingers move half as close', () => {
    expect(pinchWidth(80, 200, 100)).toBe(40);
  });

  it('clamps a pinch-out beyond the 100 percent ceiling', () => {
    expect(pinchWidth(80, 100, 200)).toBe(100);
  });
});
