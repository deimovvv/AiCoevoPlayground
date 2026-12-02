"""tope de gasto por persona

Revision ID: a7c3e19d5b42
Revises: ff28c0b97bb1
Create Date: 2026-12-02 13:20:00

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = 'a7c3e19d5b42'
down_revision: Union[str, Sequence[str], None] = 'ff28c0b97bb1'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column('users', sa.Column('spend_cap_usd', sa.Float(), nullable=True))
    op.create_table('spend',
    sa.Column('id', sa.String(length=40), nullable=False),
    sa.Column('email', sa.String(length=200), nullable=False),
    sa.Column('brand_id', sa.String(length=80), nullable=True),
    sa.Column('kind', sa.String(length=10), nullable=False),
    sa.Column('model', sa.String(length=80), nullable=False),
    sa.Column('usd', sa.Float(), nullable=False),
    sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.PrimaryKeyConstraint('id')
    )
    op.create_index(op.f('ix_spend_email'), 'spend', ['email'], unique=False)
    op.create_index(op.f('ix_spend_created_at'), 'spend', ['created_at'], unique=False)


def downgrade() -> None:
    op.drop_index(op.f('ix_spend_created_at'), table_name='spend')
    op.drop_index(op.f('ix_spend_email'), table_name='spend')
    op.drop_table('spend')
    op.drop_column('users', 'spend_cap_usd')
