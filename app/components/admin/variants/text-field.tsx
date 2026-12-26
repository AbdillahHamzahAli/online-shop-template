import { useId } from "react";
import {
  Field,
  FieldDescription,
  FieldError,
  FieldLabel,
} from "~/components/ui/field";
import { Input } from "~/components/ui/input";

type TextFieldProps = React.ComponentProps<typeof Input> & {
  label: string;
  description?: string;
  errors?: string[];
};

export function TextField({
  label,
  description,
  errors,
  ...props
}: TextFieldProps) {
  const id = useId();
  const error = errors?.[0];
  return (
    <Field data-invalid={!!error}>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <Input
        id={id}
        autoComplete="off"
        aria-invalid={!!error}
        aria-describedby={`${id}-description ${id}-error`}
        className="max-md:h-11"
        {...props}
      />
      {description && (
        <FieldDescription id={`${id}-description`}>
          {description}
        </FieldDescription>
      )}
      <FieldError id={`${id}-error`}>{error}</FieldError>
    </Field>
  );
}
